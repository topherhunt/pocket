// The quest gates' stories (design/pocket/quests/gates.md): premises, each told two ways in different tones. Plain data.
//
// A step: `at` names a site slot, the same slot meaning the same place through a telling ('keeper' is the keeper at the door). `who` speaks; `say` is the panel; `go` labels the button that does the step's work.
// `do`: 'talk' (default), 'fight' (`waves`, `pack`, `over`: levels over the gate's level), 'show' (a creature of the telling's element), 'night' (only after dark), 'tokens' (`n` treasures, one each at `n` sites; `take` is the line at each).
// `options` replaces `go` on a talk with a choice: { id, label, reply, coin?, act? }; `act` is a trust act ('help', 'theft') the nearest town holds to her. The first option is the plain one the bot takes.
// Slots filled in text: {keeper} {gate} {town} {hermit} {biome} {element} {n}.

export const TONES = ['gritty', 'serious', 'fraught', 'comic', 'exciting']

const T = (tone, title, steps) => ({ tone, title, steps })
const keeper = (say, go, more = {}) => ({ at: 'keeper', who: '{keeper}', say, go, ...more })

export const PREMISES = [
  { id: 'lost-child', ease: 2, tellings: [
    T('serious', 'The lost boy', [
      keeper('My sister\'s boy went into the cave three days ago, after a dare. Nobody here will go. I hold this gate, and I will hold it shut against you until someone brings him out.', 'I will find him'),
      { at: 'cave', who: 'a small voice in the dark', do: 'fight', pack: 2, over: 1, say: 'Something is breathing at the mouth of the cave, and behind it a boy is calling, very quietly, so that it will not hear.', go: 'Drive it off' },
      { at: 'cave', who: 'the boy', say: 'He is cold and furious and will not admit that he was crying. He asks if you saw how big it was.', go: 'Carry him home' },
      keeper('You carried him in yourself. I do not have the words, so here is the key.', 'Take the key'),
    ]),
    T('fraught', 'The boy who did not want finding', [
      keeper('A boy ran off into the cave. His father wants him back and I owe his father. Bring him, and the gate is yours.', 'I will look'),
      { at: 'cave', who: 'the boy', say: 'He shows you the marks on his arms. "If you take me back he will do it again. There is a hermit who would have me. Say you never found me."', options: [
        { id: 'home', label: 'Take him home anyway', reply: 'He stops speaking to you at the door of the cave and does not start again.', act: 'theft' },
        { id: 'hermit', label: 'Take him to the hermit', reply: 'He walks ahead of you the whole way, and does not look back.', act: 'help' },
      ] },
      { at: 'cave', who: 'what followed you out', do: 'fight', pack: 2, over: 1, say: 'You are not the only one who heard him. Something comes up the slope after you.', go: 'Stand between them' },
      keeper('It is done, one way or the other. I can see on your face that you will not tell me which. Go on through.', 'Go through'),
    ]),
  ] },
  { id: 'five-treasures', ease: 4, tellings: [
    T('exciting', 'The chieftain\'s five', [
      keeper('Chieftain\'s law: no one walks past this gate who has not laid {n} old treasures at the chieftain\'s feet. Maze, cave, wreck, ruin, the old ones hid them well. Off you go.', 'Show me where'),
      { at: 'hoard', do: 'tokens', n: 5, who: 'a sealed cache', take: 'You work the old catch loose, and the treasure comes away in your hands, heavier than it looks.', say: 'Five places are marked on the chieftain\'s map.', go: 'Open it' },
      keeper('Five! The last one to try came back with four and a limp. The chieftain says you may pass, and also that you may never have the treasures back.', 'Fair enough'),
    ]),
    T('comic', 'The chieftain\'s very important collection', [
      keeper('The chieftain collects. Spoons, mostly. There are {n} spoons out in the wilds, each one left behind by some ancient person with a lot of soup. Bring them all and the gate is yours. No, I am not joking. I wish I were.', 'Spoons'),
      { at: 'hoard', do: 'tokens', n: 5, who: 'a suspiciously well-kept hole', take: 'It is a spoon. It is, you have to admit, a very good spoon.', say: 'A cross on the map, and someone has written "soup?" beside it.', go: 'Dig' },
      keeper('The chieftain wept. Actually wept. I have held this gate for twenty years and I have never seen that. Please go away now.', 'Go through'),
    ]),
  ] },
  { id: 'heal-corruption', ease: 3, tellings: [
    T('serious', 'The grey at the well', [
      keeper('The grey has come down the valley and it is a day from {town}\'s well. We have burned what we can. I will not open this gate while that thing lives. Cut it out at the root.', 'Where is the root?'),
      { at: 'zone', who: 'the root of the grey', do: 'fight', pack: 2, over: 2, say: 'The ground here is soft and wet and warm, and it moves a little when you stop. Something has grown up round the seed to guard it.', go: 'Cut it out' },
      { at: 'town', who: 'the well-keeper of {town}', say: 'The water ran clear this morning for the first time in a month. They had you down as a stranger. They do not any more.', go: 'Say nothing' },
      keeper('I heard. The whole valley heard. Go on, with our thanks.', 'Go through'),
    ]),
    T('gritty', 'What the grey left', [
      keeper('Three of my people went out to burn the grey and came back wrong. I did what had to be done and I will not speak of it. You finish the job, and you can have the gate.', 'I will finish it'),
      { at: 'zone', who: 'what is left of them', do: 'fight', pack: 3, over: 1, say: 'Something here still wears a burner\'s coat. It turns when it hears your voice. There is nobody in there.', go: 'Put it down' },
      keeper('Did it wear a green coat? No. Do not tell me. Here. Go.', 'Go through'),
    ]),
  ] },
  { id: 'earn-trust', ease: 1, tellings: [
    T('serious', 'Three favours', [
      keeper('I do not know you, and this gate is the last thing between my people and what lies past it. Do three things for {hermit} and {town}, and I will know you. Come back after.', 'Which three?'),
      { at: 'hermit', who: 'the hermit', say: 'The old one wants wood carried and a roof mended, and asks nothing about you at all, which is its own kind of test.', go: 'Mend the roof' },
      { at: 'town', who: 'a widow of {town}', say: 'She needs a letter read that she has been carrying for a year, and you read it to her, and then you read it again.', go: 'Read it again' },
      { at: 'glade', who: 'a shepherd', do: 'fight', pack: 1, over: 1, say: 'A shepherd is holding the last of the flock against something that has come down off the rocks.', go: 'Stand with the shepherd' },
      keeper('They all say the same thing about you. That is rare. The gate is yours.', 'Go through'),
    ]),
    T('comic', 'The worst reference in the valley', [
      keeper('I need a character reference. Everybody here does. Ask {hermit}; the hermit will vouch for anyone, provided that they survive the conversation.', 'How bad can it be?'),
      { at: 'hermit', who: 'the hermit', say: 'The hermit talks for an hour about the correct way to fold a blanket, and then asks your name for the fourth time. Then, kindly, the hermit writes something down.', go: 'Take the letter' },
      { at: 'town', who: 'the clerk of {town}', say: 'The clerk reads it aloud: "This person listened about blankets." The clerk stamps it, gravely. It is the best reference anyone has had in years.', go: 'Take the stamp' },
      keeper('"Listened about blankets." Well. That is more than I can say for myself. Go through.', 'Go through'),
    ]),
  ] },
  { id: 'save-town', ease: 3, tellings: [
    T('exciting', 'The night of the horns', [
      keeper('Horns on the ridge. They are coming down on {town} tonight, and I can spare nobody. Hold the road for three charges and I will open this gate with my own hands.', 'I will hold it'),
      { at: 'town', who: 'the road into {town}', do: 'fight', waves: 3, pack: 2, over: 0, say: 'The whole town is behind you with pitchforks, and they are terrified, and they have not run. Here they come.', go: 'Hold the road' },
      keeper('They are ringing every bell in {town}. Go on, go through, before they make you stay for the speeches.', 'Go through'),
    ]),
    T('fraught', 'Who gets the wall', [
      keeper('They will hit {town} at dusk. There are two ways in, and you are one pair of hands. The granary feeds the winter. The sick-house holds forty. I will not choose for you.', 'I will go'),
      { at: 'town', who: 'the headman of {town}', say: 'The headman looks at you. There is no good answer, and everyone in the square knows that.', options: [
        { id: 'sick', label: 'Hold the sick-house', reply: 'You will all be hungry this winter. All of you will be alive to be hungry.', act: 'help', coin: -40 },
        { id: 'grain', label: 'Hold the granary', reply: 'Nobody thanks you. Some of them will not look at you. The winter will be survivable.', act: 'theft', coin: 60 },
      ] },
      { at: 'town', who: 'the thing at the wall', do: 'fight', waves: 2, pack: 2, over: 0, say: 'They come at the place you chose. Behind you someone is praying, or swearing. It sounds the same.', go: 'Hold' },
      keeper('It is finished. I will not tell you that you chose right. Nobody knows that. The gate is open.', 'Go through'),
    ]),
  ] },
  { id: 'toll', ease: 1, tellings: [
    T('comic', 'A toll of one goose', [
      keeper('Toll is one goose. I do not make the rules. Well, I do, but I made them when I was hungry, and now I may not change them.', 'I do not have a goose'),
      { at: 'town', who: 'the goose-wife of {town}', say: 'The goose-wife looks you up and down. "That goose bites." It does bite. It has already bitten you.', go: 'Take the goose' },
      { at: 'glade', who: 'the goose', do: 'fight', pack: 1, over: 0, say: 'The goose has got loose. It has found a friend, and the friend has a great many teeth.', go: 'Get the goose back' },
      keeper('That is a very fine goose. Ow. Yes. A very fine goose. Through you go.', 'Go through'),
    ]),
    T('gritty', 'The dead man\'s toll', [
      keeper('Old toll on this gate. A dead man\'s wage, paid to his widow in {town}, in your hand, not mine. I have taken that money twice before. I am not proud of it. You do it.', 'I will carry it'),
      { at: 'town', who: 'the widow', say: 'She counts the coin in front of you, without hurry, and then asks how he died. The keeper never told you.', options: [
        { id: 'true', label: 'Say you do not know', reply: 'She nods. "That is the first true thing anyone has said to me since."', act: 'help' },
        { id: 'kind', label: 'Say it was quick', reply: 'She nods, and she does not believe you, and she thanks you all the same.', coin: 20 },
      ] },
      keeper('She took it? Then we are square, her and me, as near as we will be. Go on.', 'Go through'),
    ]),
  ] },
  { id: 'champion', ease: 3, tellings: [
    T('exciting', 'The challengers\' road', [
      keeper('This gate opens to a champion and to nobody else. Beat the three who hold the road and come back with their ribbons. They have been waiting for someone worth the bother.', 'Bring them on'),
      { at: 'glade', who: 'the first of the three', do: 'fight', pack: 2, over: 0, say: '"Finally!" A young fighter throws back a cloak, a good deal too dramatically.', go: 'Fight' },
      { at: 'glade2', who: 'the second of the three', do: 'fight', pack: 2, over: 1, say: 'The second says nothing at all, and has clearly never lost.', go: 'Fight' },
      { at: 'glade3', who: 'the third of the three', do: 'fight', pack: 3, over: 1, say: 'The third is older than the other two together, and is smiling. "Ah," the old fighter says. "Good."', go: 'Fight' },
      keeper('All three ribbons. They will be telling this one for years, and telling it wrong. The gate is yours, champion.', 'Go through'),
    ]),
    T('fraught', 'The champion who should lose', [
      keeper('This gate opens to the one who beats our champion. She has a sick child, and the purse is all that pays the healer. I am only telling you what everybody knows.', 'I will meet her'),
      { at: 'town', who: 'the champion of {town}', say: 'She is tired, and very good, and she does not ask you for anything. The purse sits on a stool between you.', options: [
        { id: 'purse', label: 'Fight, and leave her the purse', reply: 'She looks at the purse, then at you, and says nothing, and fights you just as hard.', act: 'help', coin: -30 },
        { id: 'take', label: 'Fight for the purse too', reply: 'She nods. It is the rule. She expected nothing else.', act: 'theft', coin: 50 },
      ] },
      { at: 'town', who: 'the champion', do: 'fight', pack: 3, over: 1, say: 'The crowd goes quiet. Her creatures are thin and well-loved and they do not give an inch.', go: 'Fight' },
      keeper('It was clean, and that is all anyone can ask. Go through.', 'Go through'),
    ]),
  ] },
  { id: 'false-accused', ease: 2, tellings: [
    T('fraught', 'The rope at dawn', [
      keeper('They hang the tinker at dawn for stealing from {town}, and I am the one who has to do it. The gate stays shut until I am sure. I have never once been sure. Find me someone who saw.', 'I will ask'),
      { at: 'hermit', who: 'the hermit', say: 'The hermit saw who took it. It was the headman\'s son, and the hermit has an old debt to the headman. "I saw nothing, unless you make me."', go: 'Make the hermit say it' },
      { at: 'town', who: 'the headman of {town}', say: 'The headman is not surprised. "Hang the tinker, and I will see you are well paid. Name my son, and I will see you are remembered."', options: [
        { id: 'name', label: 'Name the son', reply: 'The headman does not look away from you for a long while.', act: 'help' },
        { id: 'paid', label: 'Take the money and say nothing', reply: 'The coin is warm from the headman\'s hand. You will think about that.', act: 'theft', coin: 120 },
      ] },
      keeper('It is settled, and I have a good idea how. I will have to live here after you leave. You will not. Go through.', 'Go through'),
    ]),
    T('comic', 'The trial of the pie', [
      keeper('A pie has been stolen from {town}. I cannot open a gate during an open pie investigation. It is in the bylaws. Please, please solve this.', 'Who had the pie last?'),
      { at: 'town', who: 'the baker of {town}', say: 'The baker has a list of suspects. It is everybody. The baker has underlined the hermit twice.', go: 'Ask the hermit' },
      { at: 'hermit', who: 'the hermit', say: 'The hermit has crumbs in the beard and meets your eye steadily. "I have no idea what you mean," says the hermit, chewing.', options: [
        { id: 'turn', label: 'Report the hermit', reply: 'The hermit sighs, and offers you the last slice.', act: 'theft' },
        { id: 'cover', label: 'Blame a passing bird', reply: 'A bird is arrested in its absence.', act: 'help' },
      ] },
      keeper('Case closed! The bylaws are satisfied. I have never been so tired. Off you go.', 'Go through'),
    ]),
  ] },
  { id: 'plague', ease: 3, tellings: [
    T('gritty', 'The cough in the camp', [
      keeper('Half the watch is coughing blood. I will not open a gate I cannot guard. {hermit} knows the root that treats it. It grows where the wild things are worst.', 'I will go'),
      { at: 'hermit', who: 'the hermit', say: 'The hermit draws you a map on a piece of bark, and tells you to take gloves, and does not tell you why.', go: 'Take the map' },
      { at: 'glade', who: 'what grows on the root', do: 'fight', pack: 2, over: 2, say: 'The root grows under something that has been eating well.', go: 'Clear it off' },
      keeper('There is enough for twenty and we are thirty. I know. Do not look at me. The gate is yours.', 'Go through'),
    ]),
    T('fraught', 'Enough for twenty', [
      keeper('The fever is in {town}. There is medicine for half of them, and I am told you are the one with no family here, so you are to decide who gets it. I am sorry. The gate opens after.', 'Why me?'),
      { at: 'town', who: 'the healer of {town}', say: 'The healer has two lists. The old, who begged to be left off. The ones who can still work, and who will carry the town through the winter.', options: [
        { id: 'children', label: 'The youngest first, whoever they are', reply: 'The healer writes it down, and thanks you, and hates you a little.', act: 'help' },
        { id: 'workers', label: 'The ones who can work', reply: 'The town will live. You do not stay for the burials.', coin: 40 },
      ] },
      keeper('Nobody should have asked that of you. We asked it anyway. Go through.', 'Go through'),
    ]),
  ] },
  { id: 'lost-hat', ease: 1, tellings: [
    T('comic', 'The hat', [
      keeper('I cannot open the gate without my hat. It is the official hat. The wind took it. Or a creature did. Reports differ. I would go myself but, you see, I have no hat.', 'I will get your hat'),
      { at: 'glade', who: 'something wearing a hat', do: 'fight', pack: 1, over: 0, say: 'Something is wearing the hat. It looks magnificent. It knows.', go: 'Take back the hat' },
      keeper('My hat! Slightly chewed. Now I am the keeper of the gate again, and I find that I am able to open it. Remarkable.', 'Go through'),
    ]),
    T('exciting', 'The banner on the rocks', [
      keeper('The garrison\'s banner went over the rocks in the last fight, and by law this gate stays shut until it flies. Three have gone after it. Be the fourth, and be the one who comes back.', 'I will get it'),
      { at: 'glade', who: 'the banner', do: 'fight', pack: 2, over: 1, say: 'The banner is snapping on a dead tree, and whatever killed the other three is curled round the bottom of it.', go: 'Go for it' },
      keeper('Run it up! Run it up! Open the gate!', 'Go through'),
    ]),
  ] },
  { id: 'old-debt', ease: 2, tellings: [
    T('gritty', 'The debt in {town}', [
      keeper('I do not open for free. Someone in {town} owes this gate two years of tolls. Collect it. How you do that is not my business.', 'I will talk to them'),
      { at: 'town', who: 'the debtor', say: 'He has four children and one good boot. He offers you the boot.', options: [
        { id: 'pay', label: 'Pay it yourself', reply: 'He does not thank you. He cannot look at you. You understand.', coin: -60, act: 'help' },
        { id: 'squeeze', label: 'Take what he has', reply: 'You take the boot. And the cow. His eldest watches you go.', coin: 30, act: 'theft' },
      ] },
      keeper('It is all here. I do not want to know. Go through.', 'Go through'),
    ]),
    T('comic', 'A debt of one hundred years', [
      keeper('According to the ledger {hermit} owes this gate a single turnip, plus a hundred years of interest. By my sums that is a little more than all the turnips there are.', 'I will go and ask'),
      { at: 'hermit', who: 'the hermit', say: 'The hermit reads the ledger, then eats it. "What debt?" says the hermit. Then, softer, "Give the keeper this." It is a turnip.', go: 'Take the turnip' },
      keeper('The principal! After all these years! Interest waived. It is what the founders would have wanted. Off you go.', 'Go through'),
    ]),
  ] },
  { id: 'vigil', ease: 2, tellings: [
    T('serious', 'The vigil', [
      keeper('Before anyone passes this gate they sit one night at the stones, for those who did not come back. It is not a test. There is nothing to win. Go after dark.', 'I will sit'),
      { at: 'ruin', who: 'the stones', do: 'night', say: 'Names, more than you could read in a night, cut small so they would fit. The wind drops. Somewhere behind you something is sitting up with you.', go: 'Keep the vigil', wait: 'It is too light yet. Come back after dark.' },
      keeper('You stayed till morning. You look like someone who stayed. Go through, and go quietly.', 'Go through'),
    ]),
    T('exciting', 'The night watch', [
      keeper('Something comes to the old stones after dark and the watch will not go near. Go up there at night and see what it is. Then we will talk about the gate.', 'After dark, then'),
      { at: 'ruin', who: 'the stones', do: 'night', say: 'Moonlight on the stones, and every hair on your neck stands up.', go: 'Stand your ground', wait: 'Nothing here but sheep. Come back after dark.' },
      { at: 'ruin', who: 'the thing at the stones', do: 'fight', pack: 2, over: 2, say: 'It has been behind you for some time.', go: 'Turn and fight' },
      keeper('You went up there and you came down. That is two more things than the watch did. Through you go.', 'Go through'),
    ]),
  ] },
  { id: 'proof', ease: 2, tellings: [
    T('serious', 'Show me you know them', [
      keeper('No one passes who has not walked with {element}. There is a kind of creature on the far side that will kill what it does not recognise. Bring a {element} creature that trusts you.', 'I will find one'),
      { at: 'keeper', who: '{keeper}', do: 'show', say: 'The keeper looks over your creatures, one at a time, without any hurry.', go: 'Show them', wait: 'Not yet. None of these knows {element}.' },
      keeper('That one is not afraid of you. Good. Go through, and keep it close.', 'Go through'),
    ]),
    T('comic', 'The creature fair', [
      keeper('It is the week of the fair and the gate may only be opened by someone entered in the Best {element} Creature class. I do not judge. Actually I do judge. That is the problem.', 'I will enter'),
      { at: 'keeper', who: '{keeper}', do: 'show', say: 'The keeper produces a rosette, and a long form, and a small and very serious pair of spectacles.', go: 'Present your creature', wait: 'No {element} creature, no entry. Those are the rules. I weep.' },
      keeper('Third place! Out of two! Congratulations. The gate may be opened by a prizewinner.', 'Go through'),
    ]),
  ] },
  { id: 'wreck-salvage', ease: 2, tellings: [
    T('gritty', 'What the sea brought in', [
      keeper('Your wreck had a strongbox, and that box is owed to this gate. You think that is unfair. It is. Fetch it anyway.', 'It is my wreck'),
      { at: 'wreck', who: 'the broken hull', do: 'fight', pack: 2, over: 0, say: 'Something has moved into the hull. You can smell it from the rocks.', go: 'Clear the hull' },
      { at: 'wreck', who: 'the strongbox', say: 'The lock has rusted through. Inside are letters, and a ring, and nothing that anyone would want except the person it was for.', go: 'Carry it back' },
      keeper('Letters. Well. I knew the woman they were for. I will see that she gets them. Go on through.', 'Go through'),
    ]),
    T('exciting', 'The drowned bell', [
      keeper('There is a bronze bell in the old wreck and the gate-bar is hung on its note. Ring it here and the bar lifts. Nobody has been able to get it out before the tide. Think you are faster?', 'Watch me'),
      { at: 'wreck', who: 'the wreck at low tide', do: 'fight', pack: 2, over: 1, say: 'The tide is on the turn and the hull is full of teeth.', go: 'Go in fast' },
      keeper('Ring it! RING IT! Ha! Look at that bar jump!', 'Go through'),
    ]),
  ] },
]

/** Keepers' names, drawn by seed. */
export const KEEPERS = ['Hobb Greyhand', 'Sister Maren', 'Old Tam', 'Ysolde of the Gate', 'Captain Reeve', 'Dunstan Two-Keys', 'Marrow-Anne', 'Goodman Pike', 'Ness Longwatch', 'the Bailiff', 'Corporal Wren', 'Aunt Hespera', 'Ser Oswin the Tired', 'Brother Latch', 'Mother Quill', 'Jory Saltfoot', 'Edda Three-Rings', 'Warden Coll', 'Tobin Half-Measure', 'the Reeve of Ash', 'Linnet Oakes', 'Grandfather Sorrel', 'Sergeant Bray', 'Wick the Lamplighter', 'Dame Thessaly', 'Pell Ferrier']
