# Conversation characters

Each person in the conversation video is one Inkscape SVG here, named after their cast id in
`explainer/dialogue.py` (`emily.svg`, `oliver.svg`, ...). The player (`explainer/web/office.js`) finds the parts by
their **Inkscape label** (the name in Layers and Objects; the `id` also works) and moves them. It never changes the
drawing itself, so you can redraw anything as long as the names stay.

A new person needs a `<id>.svg` here and an entry in `CAST` (name, voice, and the colours for the studio's cast
picker). If a cast member has no drawing, the default cast's drawing for that side is used.

There are 20 people: the first four (Emily, Oliver, Charlotte, Harry) and the 16 picked from the character options
page (Priya, Arjun, Aisha, Kwame, Mei, David, Sophie, Zara, Rohan, Margaret, Tom, Grace, Sam, Ananya, Leo,
Hannah). Their voices are the four British Kokoro voices installed (bf_emma, bf_isabella, bm_george, bm_lewis).

## The seated pair traced from a picture

`ethan.svg` and `maya.svg` are a different kind (`"scene": True` in `CAST`). They are cut-out puppets traced from one
picture by the project in `build/Characters.zip` (`build_puppet.py`), and are used exactly as drawn. Each keeps the
picture's own coordinates (2x of 1024 x 576): Ethan is on the left, facing right, and Maya is on the right, facing left.
So they only work as this pair.

The player seats them in the studio room from `build/Room.zip`: armchairs, a coffee table, and the big wall screen
for the slides between them. The room also has thought bubbles before a "think" line, gentle camera moves, and
subtitles. The player places each drawing at 0.66 and finds its parts by id after the drawing's own prefix (`e1_`,
`m1_`):

| id | What the player does |
|---|---|
| `<prefix>all` | The whole person, moved from the seat: a slow breath, and a lean towards the other person while talking. |
| `<prefix>torso` | The body, with what sits behind the moving parts painted in. It never moves. |
| `<prefix>head` (about `pivot_head`) | Turns, tilts and nods: on phrase ends while talking, and now and then while listening. |
| `<prefix>forearm_L`, `forearm_R` (Ethan, about their pivots) | Turned for the line's gesture. |
| `<prefix>hands` (Maya, about `pivot_hands`) | Lifted and tilted for the line's gesture. |
| `<prefix>mouth_rest` ... `mouth_smile` | Every shape is the picture's own smile scaled like a jaw. The player shows `mouth_rest` and glides its scale between the shapes' scales, with the smile while listening. |
| `<prefix>eyes_open`, `eyes_closed`, `eye_L/R`, `pupil_L/R`, `brow_L/R` | Blinks, small glances, and brows raised for questions. |

Every part stays inside the safe ranges in the project's README. Past those, the painted-in areas behind a part
would show.

They look in their twenties, so they have young voices: Maya `af_bella`, Ethan `am_puck`. `am_puck` comes from
Kokoro v1.0 (`models/kokoro-v1.0/`, the free model files from the kokoro-onnx releases), which `demo/tts.py` uses for
the voices the main model does not have; the British voices and `am_michael` sound older.

They also host the topic explainer (style `hosted`, `explainer/hosted.py`): about 10 seconds in the room, then the
wall screen grows into the full-screen explainer (`explainer/web/player.js`, shown in the room's page) while they
explain in voice-over, and for the last 10-15 seconds it shrinks back onto the wall for their conclusion. While the
screen fills the frame, the room is not drawn, so those frames render quickly.

## The frame

Draw the person seated, in a three-quarter view **facing right** (+x), in the 600 x 860 page. The person on the right
of the office is mirrored automatically. Keep the current proportions: the face around x 226-396, y 190-426 (hair
above it), the shoulders at y about 462, the desk edge crossing at about y 650. Copy an existing file to start.

The style: flat colour with soft shading (gradients, a few translucent shadow shapes, one blur filter on the cheek
shadows), no black outlines. The arms may use gradients and filters from the drawing's main `defs` too.

## Named parts

| Label | What it is | How the player uses it |
|---|---|---|
| `rig` (hidden layer) | `pivot_head` and `pivot_torso`, two small circles | the head turns about `pivot_head`, the body leans and breathes about `pivot_torso` |
| `hair_back` (layer) | long hair that falls behind the body | turns with the head |
| `body` (layer) | neck, torso, clothes | breathes and leans |
| `head` (layer) | everything that turns with the head | sways, nods and tilts |
| `eyes_open` | the open eyes, containing `eye_L` and `eye_R` | shown; each eye squeezes as a blink starts |
| `pupil_L`, `pupil_R` | iris and pupil, inside the eye (clipped by it) | moved to look around |
| `eyes_closed` | the eyes shut | shown at the middle of a blink |
| `brow_L`, `brow_R` | eyebrows | raised and knitted with the mood |
| `mouth` | contains the mouth shapes below | |
| `mouth_rest`, `mouth_A` ... `mouth_H`, `mouth_smile` | the mouth shapes | morphed into one another (only `mouth_rest` needs to be visible) |
| `arms` (layer) | `arm_L` and `arm_R`, drawn in front of the desk | |
| `arm_L`, `arm_R` | the upper arm, drawn hanging down from its shoulder at the group's origin | the shoulder is where the group's transform puts it; the player sets the angle |
| `forearm_L`, `forearm_R` | inside the upper arm, from the elbow at its origin | the elbow is where its transform puts it; the player sets the angle |
| `hand_L_relaxed`, `hand_L_open` (and `_R`) | the hands, inside the forearms | one shown at a time (open while explaining) |

L and R are as seen in the picture. Other groups (`face`, `nose`, `hair`, `glasses`) are only for finding things in
Inkscape.

## Mouths

The shapes are Preston Blair's, as Rhubarb Lip Sync names them; `explainer/voice.py` (`BLAIR`) maps Kokoro's
phonemes to them.

| Shape | Sounds |
|---|---|
| `mouth_rest` | silence |
| `mouth_A` | M B P: lips pressed |
| `mouth_B` | K S T D N, EE: teeth together, slightly open |
| `mouth_C` | EH AE, the schwa: open |
| `mouth_D` | AA: wide open |
| `mouth_E` | AO ER R: a little rounded |
| `mouth_F` | OO OW W: puckered |
| `mouth_G` | F V: upper teeth on the lower lip |
| `mouth_H` | L TH: open, tongue up |
| `mouth_smile` | not a sound: a listener's smile |

Every shape has the same five parts, labelled `inner` (the dark opening), `tongue`, `teeth_low`, `teeth` and `lips`
(the opening's outline, as a stroke). The live mouth is a copy of `mouth_rest`'s parts, with the tongue and teeth
clipped to `inner`. Each part is morphed between shapes with GSAP's MorphSVG, and the lip stroke width is blended
too. A closed mouth's `inner` has no area: the upper and lower curves are the same.

For clean morphs:

- Keep each part a single path, with no transform on it. In Inkscape, set Preferences > Behaviour > Transforms >
  Store transformation to "Optimized".
- Draw each part with the same number of nodes in every shape, starting at the left corner. Ellipses and rectangles
  are converted to paths automatically.
- Fill and stroke colours come from `mouth_rest`.
