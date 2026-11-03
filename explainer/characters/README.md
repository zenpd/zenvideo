# Conversation characters

Each person in the conversation video is one Inkscape SVG here, named after their cast id in
`explainer/dialogue.py` (`emily.svg`, `oliver.svg`, ...). The player (`explainer/web/office.js`) finds the parts by
their **Inkscape label** (the name in Layers and Objects; the `id` also works) and moves them. It never changes the
drawing itself, so you can redraw anything as long as the names stay.

A new person needs a `<id>.svg` here and an entry in `CAST` (name, voice, and the colours for the studio's cast
picker). If a cast member has no drawing, the default cast's drawing for that side is used.

## The frame

Draw the person seated, in a three-quarter view **facing right** (+x), in the 600 x 860 page. The person on the right
of the office is mirrored automatically. Keep the current proportions: the head around x 226-378, y 194-394, the
shoulders at y about 462, the desk edge crossing at about y 650. Copy an existing file to start.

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
