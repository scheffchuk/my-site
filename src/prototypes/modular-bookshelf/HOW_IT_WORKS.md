# Modular Bookshelf

Front-elevation 606 universal shelving wall paired with a categorized reading list and procedural Swiss-editorial book covers.

## Architecture

```
Tabs ("Shelf" | "List")
  ├── BookshelfWall
  │     ├── 6 modular bays (912 mm wide / 667 mm narrow)
  │     ├── SVG E-Track rails, folded shelf trays & bent steel bookends
  │     ├── Vertical-rl book spines (paper, hardcover, cloth lighting)
  │     └── Detail drawer (sticky desktop / bottom sheet on mobile)
  └── ReadingListView (categorized list + procedural SVG covers)
```

## Key Details

- **True proportions**: Pairs 912 mm and 667 mm bays across a shared center E-Track rail on desktop (`≥ 601 px`) and stacks cleanly into a centered single column on mobile.
- **Spines & covers**: Spines typeset vertically (`writing-mode: vertical-rl`) with binding creases and material lighting; volumes without custom artwork generate deterministic editorial SVG covers.
- **Keyboard & tuning**: Arrow keys rove across every book spine (updating the open detail drawer live), `Escape` closes details, and DialKit adjusts scale, lean angle, lift, gap, shadow depth, and wall surface.

## Stack

`@ui-sdk/react`, `dialkit`, inline SVG & CSS custom properties
