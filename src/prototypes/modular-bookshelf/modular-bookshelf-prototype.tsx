"use client";

import "dialkit/styles.css";
import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@ui-sdk/react/tabs";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BookshelfWall } from "./bookshelf-wall";
import {
  DEFAULT_LIBRARY_BOOKS,
  DEFAULT_SHELF_KNOBS,
  SHELF_CATEGORIES,
} from "./data";
import styles from "./modular-bookshelf.module.css";
import { ReadingListView } from "./reading-list-view";
import {
  buildShelfBays,
  buildShelfCssVars,
  createRandomShelfKnobs,
} from "./spine-layout";
import type { LibraryBook, ReadingView, ShelfSurfaceMode } from "./types";

interface ModularBookshelfPrototypeProps {
  books?: readonly LibraryBook[];
}

export default function ModularBookshelfPrototype({
  books = DEFAULT_LIBRARY_BOOKS,
}: ModularBookshelfPrototypeProps) {
  const { resolvedTheme } = useTheme();
  const [isDark, setIsDark] = useState(resolvedTheme === "dark");
  const [view, setView] = useState<ReadingView>("shelf");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const bookRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [resolvedTheme]);

  const bays = useMemo(() => buildShelfBays(books, SHELF_CATEGORIES), [books]);
  const shelfOrder = useMemo(() => bays.flat(), [bays]);
  const selectedBook = useMemo(
    () => shelfOrder.find((entry) => entry.id === selectedId) ?? null,
    [shelfOrder, selectedId],
  );

  const controller = useDialKitController(
    "Modular Bookshelf",
    {
      scale: [DEFAULT_SHELF_KNOBS.scale - 0.04, 0.8, 1.2, 0.01],
      leanAngle: [DEFAULT_SHELF_KNOBS.leanAngle, 0, 12, 0.5],
      selectLift: [DEFAULT_SHELF_KNOBS.selectLift, 2, 14, 1],
      spineGap: [DEFAULT_SHELF_KNOBS.spineGap, 0, 4, 0.5],
      shadowDepth: [DEFAULT_SHELF_KNOBS.shadowDepth, 0, 1.5, 0.05],
      surface: {
        type: "select",
        options: ["adaptive", "gallery"],
        default: DEFAULT_SHELF_KNOBS.surface,
      },
      pickRandom: { type: "action", label: "Pick Random Book" },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:modular-bookshelf:knobs",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "pickRandom" && shelfOrder.length > 0) {
          const picked =
            shelfOrder[Math.floor(Math.random() * shelfOrder.length)];
          if (picked) {
            setView("shelf");
            setSelectedId(picked.id);
          }
        } else if (action === "randomize") {
          controller.setValues(createRandomShelfKnobs());
        } else if (action === "reset") {
          controller.resetValues();
        }
      },
    },
  );

  const surface: ShelfSurfaceMode =
    controller.values.surface === "gallery" ? "gallery" : "adaptive";
  const knobs = {
    scale: controller.values.scale,
    leanAngle: controller.values.leanAngle,
    selectLift: controller.values.selectLift,
    spineGap: controller.values.spineGap,
    shadowDepth: controller.values.shadowDepth,
    surface,
  };

  const handleSelectBook = useCallback((id: string) => {
    setSelectedId((current) => (current === id ? null : id));
  }, []);

  const registerBookRef = useCallback(
    (id: string, node: HTMLButtonElement | null) => {
      bookRefs.current[id] = node;
    },
    [],
  );

  useEffect(() => {
    if (!selectedId) return;
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [selectedId]);

  const handleBookKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
      if (event.key === "Escape" && selectedId) {
        event.preventDefault();
        setSelectedId(null);
        return;
      }

      const index = shelfOrder.findIndex((entry) => entry.id === id);
      let next: LibraryBook | undefined;

      if (event.key === "ArrowRight") next = shelfOrder[index + 1];
      if (event.key === "ArrowLeft") next = shelfOrder[index - 1];
      if (event.key === "Home") next = shelfOrder[0];
      if (event.key === "End") next = shelfOrder[shelfOrder.length - 1];

      if (!next) return;
      event.preventDefault();

      if (selectedId) setSelectedId(next.id);
      bookRefs.current[next.id]?.focus();
    },
    [selectedId, shelfOrder],
  );

  return (
    <div
      className={styles.page}
      data-surface={surface}
      style={buildShelfCssVars(knobs)}
    >
      <Tabs
        value={view}
        onValueChange={(next) => {
          if (next === "shelf" || next === "list") setView(next);
        }}
      >
        <header className={styles.header}>
          <h2 className={styles.title}>Reading</h2>
          <p className={styles.intro}>
            A 606 wall shelf and catalog of books worth revisiting.
          </p>

          <TabsList className={styles.tabsList} aria-label="Reading view">
            <TabsTab value="shelf" className={styles.tab}>
              Shelf
            </TabsTab>
            <TabsTab value="list" className={styles.tab}>
              List
            </TabsTab>
            <TabsIndicator className={styles.tabIndicator} />
          </TabsList>
        </header>

        <TabsPanel value="shelf">
          <BookshelfWall
            categories={SHELF_CATEGORIES}
            bays={bays}
            selectedBook={selectedBook}
            onSelectBook={handleSelectBook}
            onCloseDetails={() => setSelectedId(null)}
            onBookKeyDown={handleBookKeyDown}
            registerBookRef={registerBookRef}
          />
        </TabsPanel>

        <TabsPanel value="list">
          <ReadingListView categories={SHELF_CATEGORIES} bays={bays} />
        </TabsPanel>
      </Tabs>

      <DialRoot
        productionEnabled
        position="bottom-right"
        defaultOpen={false}
        theme={isDark ? "dark" : "light"}
      />
    </div>
  );
}
