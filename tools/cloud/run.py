# Runs jobs on Modal, each in its own container, all at once. Only the files a job names are uploaded; it has no access to the repo.
#   modal run tools/cloud/run.py --jobs <jobs.json>
# That needs this Mac awake and online throughout. To send jobs and go, then fetch what is done, as often as need be, within 7 days:
#   modal run --detach tools/cloud/run.py --jobs <jobs.json> --send <sent.json>
#   modal run tools/cloud/run.py --fetch <sent.json>
# jobs.json lists {"id", "on", "files", "cmds", "out"}: `on` is a function below, `files` are repo-relative paths placed under /repo,
# `cmds` are argument lists run there in turn, and every file they leave in the folder `out` comes back to the same path here.
# Each line a job prints that starts with "pilot: " is passed on as "<id> ...". A finished job prints one "cloud: {json}" line once its
# files are in place, so a run cut short keeps what it finished. Spending is capped by the workspace budget, and the timeouts and
# MAX_AT_ONCE bound what one run can cost.
import json
import os
import resource
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import modal

REPO = '/repo'
TIMEOUT_S, MAX_AT_ONCE = 3600, 20
NODE_TIMEOUT_S = 5400   # the longest terrain sector bakes and is checked in a little over an hour
BLENDER = 'blender-5.2.0-linux-x64'
BLENDER_SHA256 = '96f6c181a30f4950607839dc84d42a354b250d8a0231b098b59b7bc69c351c48'
NODE, NODE_SHA256 = 'node-v26.3.0-linux-x64', '0ce210831380ab75a5fec0d3fb6b5af0958898016b2cae51cc2fa11057d2f77e'

app = modal.App('pocket-jobs')

# Blender's own Python is 3.13, which the xatlas wheel must match. Its version is package.json's mesh:pydeps.
blender_image = (
    modal.Image.debian_slim(python_version='3.13')
    .apt_install('curl', 'xz-utils', 'libx11-6', 'libxi6', 'libxxf86vm1', 'libxfixes3', 'libxrender1', 'libxkbcommon0', 'libsm6', 'libice6', 'libgl1', 'libegl1', 'libgomp1')
    .run_commands(
        f'curl -fsSLo /b.tar.xz https://download.blender.org/release/Blender5.2/{BLENDER}.tar.xz'
        f' && echo "{BLENDER_SHA256}  /b.tar.xz" | sha256sum -c && mkdir /opt/blender'
        ' && tar -xJf /b.tar.xz --strip-components=1 -C /opt/blender && rm /b.tar.xz && ln -s /opt/blender/blender /usr/local/bin/blender',
        f'python -m pip install --no-deps --only-binary=:all: --target {REPO}/tools/mesh/.pydeps xatlas==0.0.11',
        'blender --background --factory-startup --version',
    )
    .env({'OPENBLAS_NUM_THREADS': '1'})   # else numpy starts a thread for each of the host's cores
)


# Node as on the Mac, since the terrain's kept files are keyed by its version, with the packages package-lock.json pins.
node_image = (
    modal.Image.debian_slim(python_version='3.13')
    .apt_install('curl', 'xz-utils', 'webp')
    .run_commands(
        f'curl -fsSLo /n.tar.xz https://nodejs.org/dist/{NODE.split("-")[1]}/{NODE}.tar.xz && echo "{NODE_SHA256}  /n.tar.xz" | sha256sum -c'
        ' && tar -xJf /n.tar.xz --strip-components=1 -C /usr/local && rm /n.tar.xz && node --version'
    )
    .add_local_file('package.json', f'{REPO}/package.json', copy=True)
    .add_local_file('package-lock.json', f'{REPO}/package-lock.json', copy=True)
    .run_commands(f'cd {REPO} && npm ci --ignore-scripts --no-audit --no-fund')
)


def work(job):
    t0 = time.time()
    for name, data in job['data'].items():
        path = os.path.join(REPO, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(data)
    out, tail, code = os.path.join(REPO, job['out']), '', 0
    os.makedirs(out, exist_ok=True)
    for cmd in job['cmds']:
        run = subprocess.Popen(cmd, cwd=REPO, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        for line in run.stdout:
            if line.startswith('pilot: '):
                print(job['id'], line[7:], end='', flush=True)
            tail = (tail + line)[-4000:]
        code = run.wait()
        if code:
            break
    used = resource.getrusage(resource.RUSAGE_CHILDREN)
    made = {}
    if code == 0:
        for folder, _, names in os.walk(out):
            for n in names:
                name = os.path.relpath(os.path.join(folder, n), REPO)
                if name not in job['data']:
                    with open(os.path.join(REPO, name), 'rb') as f:
                        made[name] = f.read()
    return {'id': job['id'], 'code': code, 'tail': tail, 'seconds': round(time.time() - t0), 'cpu': round(used.ru_utime + used.ru_stime), 'made': made}


# CPU and memory bill at the first figure or at what is used, whichever is more, and are capped at the second. A thread kept busy bills as one core.
# A mesh build waits on one thread for most of its time and runs its ray tests on all it is given (build.mjs gives it 8).
@app.function(image=blender_image, cpu=(0.5, 8), memory=(3072, 6144), timeout=TIMEOUT_S, max_containers=MAX_AT_ONCE)
def blender(job):
    return work(job)


# A terrain bake runs four workers for its cutting and painting, but is on one thread for most of its time, and a solve for all of it.
@app.function(image=node_image, cpu=(1, 4), memory=(4096, 8192), timeout=NODE_TIMEOUT_S, max_containers=MAX_AT_ONCE)
def node(job):
    return work(job)


ON = {'blender': blender, 'node': node}


def place(r):
    for name, body in r.pop('made').items():
        os.makedirs(os.path.dirname(name), exist_ok=True)
        with open(name + '.part', 'wb') as f:
            f.write(body)
        os.replace(name + '.part', name)
    print('cloud:', json.dumps(r), flush=True)


@app.local_entrypoint()
def main(jobs: str = '', send: str = '', fetch: str = ''):
    def load(j):
        data = {}
        for name in j['files']:
            with open(name, 'rb') as f:
                data[name] = f.read()
        return {**j, 'data': data}

    if fetch:
        with open(fetch) as f:
            sent = json.load(f)
        run = {i: lambda c=c: modal.FunctionCall.from_id(c).get(timeout=0) for i, c in sent.items()}
    else:
        with open(jobs) as f:
            todo = json.load(f)
        if send:
            with ThreadPoolExecutor(MAX_AT_ONCE) as pool:
                calls = list(pool.map(lambda j: ON[j['on']].spawn(load(j)).object_id, todo))
            with open(send, 'w') as f:
                json.dump({j['id']: c for j, c in zip(todo, calls)}, f)
            return
        run = {j['id']: lambda j=j: ON[j['on']].remote(load(j)) for j in todo}

    with ThreadPoolExecutor(MAX_AT_ONCE) as pool:
        out = {pool.submit(go): i for i, go in run.items()}
        for done in as_completed(out):
            e = done.exception()
            if fetch and isinstance(e, TimeoutError):
                print('cloud-running:', out[done], flush=True)
            elif e:
                print('cloud:', json.dumps({'id': out[done], 'code': -1, 'tail': f'{type(e).__name__}: {e}', 'seconds': None}), flush=True)
            else:
                place(done.result())
