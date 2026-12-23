# Home Screen widget

Pictures for the Record Room widget on iPhone and iPad (made in Claude). They are not part of the web app and are not deployed with it.

- `img/day`, `img/evening`: the room with each record on the deck, in the daylight and evening lighting.
- `img/shelf-day`, `img/shelf-evening`: the shelf up close, each picture with one record pulled forward.
- `img/deck.jpg`, `img/deck-wide.jpg`, `img/disc/<id>.jpg` (side A), `img/disc/b-<id>.jpg` (side B), `img/sheen.png`, `img/arm.png`: the turntable from above in layers, so the disc can turn and the arm can swing. The arm's pivot is the middle of its picture.

This folder lives on the branch `claude/project-thread-nlk8i4` only. Do not delete the branch: the widget loads the pictures from it.
- `tools/`: the scripts that rendered them from the app's own scene. They use temporary paths and are kept for reference.

The sleeve on the ledge is the app's own drawn sleeve, not the album cover, and the Polaroids are blank.
