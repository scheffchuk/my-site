/**
 * Authentic vector artwork for Chrollo Lucilfer's Skill Hunter (盗賊の極意) book.
 *
 * Proportions match the physical book:
 * - Front / Back cover: 620 × 1000
 * - Spine: 124 × 1000 (right-to-left Japanese binding: spine sits on the right
 *   edge of the front cover and the left edge of the back cover)
 */

export const BOOK_COLORS = {
  clothCrimson: "#872031",
  clothCrimsonDeep: "#6e1726",
  bindingBlack: "#171619",
  bindingInk: "#151417",
  calligraphyYellow: "#ecd91f",
  printWhite: "#f2f5f9",
  outlineDark: "#1b1619",
  crossHairline: "#4a1721",
} as const;

/**
 * Hunter x Hunter script reading 「とうぞくのごくい」 (盗賊の極意 / Bandit's Secret).
 * Drawn in the 620 × 1000 front-cover coordinate space.
 */
const HXH_SCRIPT_SVG = `
  <g fill="${BOOK_COLORS.bindingInk}" stroke="${BOOK_COLORS.bindingInk}" stroke-linecap="butt" stroke-linejoin="round">
    <!-- と (Φ): circle with vertical bar extending slightly past top and bottom -->
    <circle cx="58" cy="146" r="23.5" fill="none" stroke-width="11" />
    <line x1="58" y1="98" x2="58" y2="194" stroke-width="11" />

    <!-- う (∩): tall inverted U arch -->
    <path d="M 97 192 L 97 128 C 97 101 142 101 142 128 L 142 192" fill="none" stroke-width="11.5" />

    <!-- ぞ (8.): figure eight + dakuten dot -->
    <ellipse cx="177" cy="121" rx="16.5" ry="18.5" fill="none" stroke-width="10.5" />
    <ellipse cx="177" cy="162" rx="19" ry="20.5" fill="none" stroke-width="10.5" />
    <circle cx="209" cy="180" r="8.5" stroke="none" />

    <!-- く (U+K): U-curve sharing its right vertical stem with a K chevron -->
    <path d="M 230 95 L 230 160 C 230 189 264 189 264 160 L 264 95" fill="none" stroke-width="11.5" />
    <path d="M 296 95 L 265 140 L 298 190" fill="none" stroke-width="11.5" stroke-linejoin="miter" />

    <!-- の (•J): upper-left dot + J hook -->
    <circle cx="324" cy="121" r="14.5" stroke="none" />
    <path d="M 354 95 L 354 160 C 354 180 344 184 322 184" fill="none" stroke-width="11.5" />

    <!-- ご (冂.): square arch with lower inner dot + dakuten dot -->
    <path d="M 374 189 L 374 100 L 414 100 L 414 189" fill="none" stroke-width="11.5" stroke-linejoin="round" />
    <circle cx="395" cy="163" r="13.5" stroke="none" />
    <circle cx="433" cy="179" r="8.5" stroke="none" />

    <!-- く (U+K): second occurrence -->
    <path d="M 462 93 L 462 158 C 462 187 496 187 496 158 L 496 93" fill="none" stroke-width="11.5" />
    <path d="M 528 93 L 497 138 L 530 188" fill="none" stroke-width="11.5" stroke-linejoin="miter" />

    <!-- い (●): solid circle -->
    <circle cx="563" cy="139" r="24.5" stroke="none" />
  </g>
`;

/**
 * Shared calligraphic 「極」 paths in a local 520 × 260 coordinate system
 * so both the front cover and the unobstructed spine emblem use identical brushwork.
 */
const GOKU_CALLIGRAPHY_PATHS = `
  <!-- Left radical 木: horizontal bar with upward flare -->
  <path d="M 8 44 C 42 58 104 62 156 46 C 168 42 174 28 176 20 C 186 28 200 40 204 48 C 184 54 162 60 136 68 C 92 78 40 76 20 62 C 12 56 7 50 8 44 Z" />

  <!-- Left radical 木: vertical trunk tapering downward with bottom hook -->
  <path d="M 94 21 C 108 21 126 22 138 26 C 133 42 128 62 126 80 C 124 126 122 174 122 204 C 134 198 150 192 162 186 C 152 200 132 220 118 244 C 112 254 102 257 93 253 C 86 249 87 236 92 223 C 100 200 104 158 105 116 C 106 82 104 46 94 21 Z" />

  <!-- Left radical 木: left downward crescent sweep -->
  <path d="M 108 68 C 90 106 58 158 24 205 C 56 178 92 140 114 92 Z" />

  <!-- Left radical 木: right curved drop -->
  <path d="M 122 70 C 150 85 180 108 181 134 C 182 152 162 164 146 160 C 137 157 139 144 144 132 C 150 117 144 98 120 81 Z" />

  <!-- Right side 亟: top horizontal sweeping bar + sharp inward return -->
  <path d="M 206 26 C 276 30 356 18 422 2 C 440 12 454 20 458 26 C 424 34 392 42 364 52 C 350 57 336 61 324 62 C 344 48 366 32 386 22 C 330 34 268 42 216 38 Z" />

  <!-- Right side 亟: middle-left 口 (tilted hollow brush parallelogram) -->
  <path fill-rule="evenodd" d="
    M 188 84
    C 208 92 238 88 270 73
    C 282 69 292 80 291 96
    C 290 114 283 136 278 153
    C 270 150 263 145 255 142
    C 243 143 229 146 219 149
    C 213 130 203 108 188 84 Z
    M 220 101
    C 226 114 231 126 235 134
    C 245 131 255 128 263 127
    C 266 114 269 100 269 91
    C 253 96 235 100 220 101 Z
  " />

  <!-- Right side 亟: right 又 crisp calligraphic arch and sweeping hook -->
  <path d="M 294 74 C 346 80 404 70 446 48 C 454 54 460 64 458 76 C 452 110 416 140 360 166 C 334 178 308 187 282 192 C 314 170 346 146 384 122 C 414 102 430 82 428 72 C 396 82 362 88 334 90 C 350 106 358 124 352 146 C 344 164 324 180 292 192 C 304 174 322 152 324 130 C 326 110 314 90 294 74 Z" />

  <!-- Right side 亟: sweeping lower-right blade tail -->
  <path d="M 336 86 C 370 110 410 142 452 160 C 480 172 508 170 526 162 C 516 180 494 198 472 200 C 438 202 398 172 358 134 C 344 120 334 102 336 86 Z" />

  <!-- Right side 亟: bottom arched base stroke (一) -->
  <path d="M 152 234 C 202 198 278 178 358 178 C 418 178 478 194 522 220 C 512 230 500 234 488 228 C 440 206 388 192 334 192 C 272 192 212 212 164 242 C 157 244 151 239 152 234 Z" />
`;

/**
 * Iconic white segmented handprint overlapping the lower half of the front cover
 * and reaching up across the black 「極」 box.
 * Drawn in the 620 × 1000 front-cover coordinate space.
 */
const HANDPRINT_SVG = `
  <g fill="${BOOK_COLORS.printWhite}" stroke="${BOOK_COLORS.outlineDark}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">
    <!-- THUMB (far left) -->
    <!-- 1. Upper thumb phalanx -->
    <path d="M 52 536 C 66 534 88 550 102 566 C 110 580 118 608 126 628 C 122 640 106 660 94 668 C 84 668 76 644 68 618 C 58 588 42 566 44 550 C 44 541 48 537 52 536 Z" />
    <!-- 2. Tiny thumb crease sliver -->
    <path d="M 110 670 C 114 662 126 654 135 656 C 136 662 124 672 113 673 Z" />
    <!-- 3. Lower thumb pad -->
    <path d="M 102 690 C 112 684 134 679 144 684 C 152 694 160 708 160 718 C 154 728 144 732 138 746 C 132 760 126 774 121 778 C 116 776 115 758 112 738 C 108 718 96 704 102 690 Z" />

    <!-- INDEX FINGER (2nd from left) -->
    <!-- 4. Index fingertip (over upper-left of 木) -->
    <path d="M 114 236 C 128 234 138 256 145 288 C 150 314 144 342 128 354 C 116 360 106 336 102 308 C 98 278 102 238 114 236 Z" />
    <!-- 5. Index middle phalanx -->
    <path d="M 134 380 C 146 378 160 398 164 420 C 166 436 158 448 150 447 C 140 446 130 424 128 402 C 127 390 129 381 134 380 Z" />
    <!-- 6. Index base phalanx (sinuous hourglass crossing bottom white border) -->
    <path d="M 168 462 C 180 462 188 478 186 498 C 184 512 184 528 190 542 C 194 554 188 574 179 583 C 173 586 172 574 175 562 C 178 550 170 534 162 522 C 154 508 152 488 158 472 C 161 465 164 462 168 462 Z" />

    <!-- MIDDLE FINGER (center, tallest) -->
    <!-- 7. Middle fingertip (straddling top white border above 口) -->
    <path d="M 265 218 C 282 218 294 240 296 270 C 298 298 290 324 274 329 C 258 333 246 306 246 276 C 246 244 250 218 265 218 Z" />
    <!-- 8. Middle phalanx -->
    <path d="M 274 366 C 288 367 300 389 300 415 C 300 439 294 458 284 459 C 272 460 260 437 260 409 C 260 385 264 365 274 366 Z" />
    <!-- 9. Middle base phalanx (dome crossing bottom white border) -->
    <path d="M 282 484 C 292 486 302 502 305 518 C 308 532 308 544 308 550 C 296 552 280 558 270 560 C 266 552 264 532 262 516 C 268 502 275 483 282 484 Z" />

    <!-- RING FINGER (4th from left) -->
    <!-- 10. Ring fingertip (straddling top white border over 亟) -->
    <path d="M 442 236 C 456 238 460 264 458 294 C 456 320 446 340 434 346 C 422 340 408 324 408 302 C 408 276 426 234 442 236 Z" />
    <!-- 11. Ring middle phalanx -->
    <path d="M 408 356 C 418 356 428 380 428 406 C 428 430 416 450 404 450 C 394 450 388 428 388 406 C 388 382 398 356 408 356 Z" />
    <!-- 12. Ring base phalanx (egg shape crossing bottom white border) -->
    <path d="M 387 473 C 398 474 408 502 409 528 C 410 548 400 564 388 564 C 374 564 360 548 360 534 C 362 516 376 472 387 473 Z" />

    <!-- PINKY FINGER (far right) -->
    <!-- 13. Pinky fingertip (straddling far-right bottom white border) -->
    <path d="M 556 416 C 566 418 572 430 568 448 C 562 468 554 494 546 508 C 538 516 526 518 518 516 C 510 506 508 484 510 464 C 516 448 538 414 556 416 Z" />
    <!-- 14. Pinky middle phalanx -->
    <path d="M 502 532 C 512 536 518 556 522 572 C 518 590 508 610 496 614 C 488 610 482 590 479 572 C 480 554 492 528 502 532 Z" />
    <!-- 15. Pinky lower sliver -->
    <path d="M 464 612 C 474 616 488 630 491 642 C 486 648 474 646 468 636 C 464 628 462 618 464 612 Z" />

    <!-- PALM PADS (5 distinct organic regions) -->
    <!-- 16. Upper-left palm pad -->
    <path d="M 294 580 C 306 580 310 584 306 592 C 296 604 296 624 300 642 C 304 658 298 672 280 686 C 260 700 238 712 224 710 C 210 708 198 684 198 660 C 198 636 212 618 226 602 C 240 586 268 580 294 580 Z" />

    <!-- 17. Upper-right palm pad -->
    <path d="M 358 590 C 374 590 394 610 408 616 C 424 622 434 622 442 634 C 448 646 462 654 474 660 C 484 668 489 690 487 704 C 484 714 468 710 452 714 C 436 718 422 726 408 725 C 392 724 384 706 378 688 C 372 670 362 656 352 646 C 350 632 352 600 358 590 Z" />

    <!-- 18. Center crescent arch pad -->
    <path d="M 326 684 C 344 684 364 700 372 714 C 374 720 364 724 354 722 C 344 720 338 726 328 730 C 320 734 312 738 306 732 C 300 728 292 734 282 734 C 274 734 272 726 278 716 C 288 700 308 684 326 684 Z" />

    <!-- 19. Lower-left palm heel pad -->
    <path d="M 206 742 C 218 742 228 770 240 790 C 254 810 274 820 282 838 C 292 864 298 904 288 924 C 278 938 246 938 218 940 C 194 941 166 910 152 878 C 138 846 140 812 154 784 C 166 760 188 742 206 742 Z" />

    <!-- 20. Lower-right palm heel pad -->
    <path d="M 468 730 C 484 731 488 750 492 774 C 498 804 504 834 490 864 C 474 896 440 920 416 942 C 406 952 394 946 380 936 C 358 920 336 904 330 878 C 322 848 314 812 316 788 C 318 766 338 750 358 750 C 378 750 394 758 414 754 C 434 750 450 729 468 730 Z" />
  </g>
`;

/**
 * Ornate inverted cross (Chrollo's cross) and top 4-pointed diamond star emblem
 * for the back cover. Drawn in the 620 × 1000 back-cover coordinate space.
 */
const BACK_CROSS_SVG = `
  <g transform="translate(306, -18)">
    <!-- Top 4-pointed ornate fleur/diamond star (cy = 342) -->
    <g transform="translate(0, 342)" fill="${BOOK_COLORS.printWhite}">
      <!-- North fleur petal -->
      <path d="M 0 -41 C 6 -33 13 -26 11 -19 C 10 -15 7 -14 4 -13 L 6 -9 L -6 -9 L -4 -13 C -7 -14 -10 -15 -11 -19 C -13 -26 -6 -33 0 -41 Z" />
      <!-- South fleur petal -->
      <path d="M 0 41 C 6 33 13 26 11 19 C 10 15 7 14 4 13 L 6 9 L -6 9 L -4 13 C -7 14 -10 15 -11 19 C -13 26 -6 33 0 41 Z" />
      <!-- West fleur petal -->
      <path d="M -39 0 C -31 -6 -24 -13 -17 -11 C -13 -10 -12 -7 -11 -4 L -8 -6 L -8 6 L -11 4 C -12 7 -13 10 -17 11 C -24 13 -31 6 -39 0 Z" />
      <!-- East fleur petal -->
      <path d="M 39 0 C 31 -6 24 -13 17 -11 C 13 -10 12 -7 11 -4 L 8 -6 L 8 6 L 11 4 C 12 7 13 10 17 11 C 24 13 31 6 39 0 Z" />
      <!-- Center diamond frame with inner burgundy ring and solid diamond core -->
      <polygon points="0,-17 16,0 0,17 -16,0" fill="${BOOK_COLORS.printWhite}" />
      <polygon points="0,-11.5 10.5,0 0,11.5 -10.5,0" fill="${BOOK_COLORS.clothCrimson}" />
      <polygon points="0,-7.5 6.8,0 0,7.5 -6.8,0" fill="${BOOK_COLORS.printWhite}" />
    </g>

    <!-- Main Inverted Cross (top y=432, crossbar cy=664, bottom y=790) -->
    <path fill="${BOOK_COLORS.printWhite}" d="
      M 0 432
      C 7 438 12 448 13 458
      C 17 453 24 450 30 454
      C 35 458 36 466 32 471
      C 29 468 25 466 21 469
      C 15 473 11 486 10 508
      C 8.5 544 8.5 608 10.5 642
      C 11.5 652 16 655 26 655
      L 58 655
      C 66 655 70 651 71 646
      C 71 642 68 638 65 636
      C 70 632 77 632 82 638
      C 86 643 85 649 81 653
      C 89 655 96 659 101 664
      C 96 669 89 673 81 675
      C 85 679 86 685 82 690
      C 77 696 70 696 65 692
      C 68 690 71 686 71 682
      C 70 677 66 673 58 673
      L 26 673
      C 16 673 11.5 676 10.5 686
      C 9.5 704 11 728 14 740
      C 16 748 21 753 26 753
      C 30 753 33 750 34 746
      C 38 752 37 760 31 764
      C 25 768 17 766 13 761
      C 12 772 7 782 0 790
      C -7 782 -12 772 -13 761
      C -17 766 -25 768 -31 764
      C -37 760 -38 752 -34 746
      C -33 750 -30 753 -26 753
      C -21 753 -16 748 -14 740
      C -11 728 -9.5 704 -10.5 686
      C -11.5 676 -16 673 -26 673
      L -58 673
      C -66 673 -70 677 -71 682
      C -71 686 -68 690 -65 692
      C -70 696 -77 696 -82 690
      C -86 685 -85 679 -81 675
      C -89 673 -96 669 -101 664
      C -96 659 -89 655 -81 653
      C -85 649 -86 643 -82 638
      C -77 632 -70 632 -65 636
      C -68 638 -71 642 -71 646
      C -70 651 -66 655 -58 655
      L -26 655
      C -16 655 -11.5 652 -10.5 642
      C -8.5 608 -8.5 544 -10 508
      C -11 486 -15 473 -21 469
      C -25 466 -29 468 -32 471
      C -36 466 -35 458 -30 454
      C -24 450 -17 453 -13 458
      C -12 448 -7 438 0 432 Z
    " />

    <!-- Signature subtle central crimson hairline + 4 fleur-de-lis teardrop cutouts -->
    <g fill="${BOOK_COLORS.clothCrimson}" stroke="${BOOK_COLORS.crossHairline}" stroke-width="1.5" stroke-linecap="round">
      <line x1="0" y1="470" x2="0" y2="754" />
      <line x1="-72" y1="664" x2="72" y2="664" />
      <!-- Top teardrop cutout -->
      <path d="M 0 457 C 3.4 461 3.4 469 0 474 C -3.4 469 -3.4 461 0 457 Z" stroke="none" />
      <!-- Bottom teardrop cutout -->
      <path d="M 0 747 C 3.6 753 3.6 761 0 767 C -3.6 761 -3.6 753 0 747 Z" stroke="none" />
      <!-- Left teardrop cutout -->
      <path d="M -83 664 C -78 660.6 -70 660.6 -65 664 C -70 667.4 -78 667.4 -83 664 Z" stroke="none" />
      <!-- Right teardrop cutout -->
      <path d="M 83 664 C 78 660.6 70 660.6 65 664 C 70 667.4 78 667.4 83 664 Z" stroke="none" />
    </g>
  </g>
`;

export function buildFrontCoverSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 1000" width="620" height="1000">
  <!-- Matte black cloth outer binding frame -->
  <rect x="0" y="0" width="620" height="1000" fill="${BOOK_COLORS.bindingBlack}" />
  <!-- Deep crimson cloth cover panel -->
  <rect x="18" y="22" width="582" height="956" fill="${BOOK_COLORS.clothCrimson}" />
  <!-- Hunter x Hunter script: とうぞくのごくい -->
  ${HXH_SCRIPT_SVG}
  <!-- Black kanji box with crisp white frame -->
  <rect x="29" y="222" width="558" height="288" fill="${BOOK_COLORS.bindingBlack}" stroke="${BOOK_COLORS.printWhite}" stroke-width="8" />
  <!-- Yellow calligraphic 極 -->
  <g fill="${BOOK_COLORS.calligraphyYellow}" transform="translate(42, 238)">
    ${GOKU_CALLIGRAPHY_PATHS}
  </g>
  <!-- White segmented handprint overlapping cover and kanji box -->
  ${HANDPRINT_SVG}
</svg>`;
}

export function buildSpineSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 124 1000" width="124" height="1000">
  <!-- Solid matte black cloth spine -->
  <rect x="0" y="0" width="124" height="1000" fill="${BOOK_COLORS.bindingBlack}" />
  <!-- Upper burgundy box with crisp white frame -->
  <rect x="9" y="34" width="106" height="132" fill="${BOOK_COLORS.clothCrimson}" stroke="${BOOK_COLORS.printWhite}" stroke-width="7.5" />
  <!-- Second burgundy box with crisp white frame & yellow 極 -->
  <rect x="9" y="222" width="106" height="132" fill="${BOOK_COLORS.clothCrimson}" stroke="${BOOK_COLORS.printWhite}" stroke-width="7.5" />
  <!-- Compact unobstructed yellow calligraphic 極 cleanly centered inside the spine box -->
  <g fill="${BOOK_COLORS.calligraphyYellow}" transform="translate(20, 248) scale(0.158, 0.31)">
    ${GOKU_CALLIGRAPHY_PATHS}
  </g>
</svg>`;
}

export function buildBackCoverSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 1000" width="620" height="1000">
  <!-- Matte black cloth outer binding frame -->
  <rect x="0" y="0" width="620" height="1000" fill="${BOOK_COLORS.bindingBlack}" />
  <!-- Deep crimson cloth back panel -->
  <rect x="20" y="22" width="582" height="956" fill="${BOOK_COLORS.clothCrimson}" />
  <!-- Chrollo's ornate inverted cross & 4-pointed star -->
  ${BACK_CROSS_SVG}
</svg>`;
}
