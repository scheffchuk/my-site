import type { KeyboardEvent } from "react";
import { BookDetailsDrawer } from "./book-details-drawer";
import { BookSpine } from "./book-spine";
import styles from "./modular-bookshelf.module.css";
import { ETrackRail, FoldedShelfTray } from "./shelf-hardware";
import type { LibraryBook, ShelfCategory } from "./types";

interface BookshelfWallProps {
  categories: readonly ShelfCategory[];
  bays: readonly (readonly LibraryBook[])[];
  selectedBook: LibraryBook | null;
  onSelectBook: (id: string) => void;
  onCloseDetails: () => void;
  onBookKeyDown: (event: KeyboardEvent<HTMLButtonElement>, id: string) => void;
  registerBookRef: (id: string, node: HTMLButtonElement | null) => void;
}

export function BookshelfWall({
  categories,
  bays,
  selectedBook,
  onSelectBook,
  onCloseDetails,
  onBookKeyDown,
  registerBookRef,
}: BookshelfWallProps) {
  return (
    <section className={styles.section} aria-label="Books bookshelf">
      <h2 className={styles.sectionHeading}>Books</h2>

      <div className={styles.wall}>
        <div className={styles.system}>
          {bays.map((bayBooks, bayIndex) => {
            const bayClasses = [
              styles.bay,
              bayIndex % 2 === 1 ? styles.bayNarrow : styles.bayWide,
              bayIndex === 0 ? styles.mobileFirst : "",
              bayIndex === bays.length - 1 ? styles.mobileLast : "",
              bayIndex < 2 ? styles.desktopFirst : "",
              bayIndex >= bays.length - 2 ? styles.desktopLast : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <div
                key={categories[bayIndex]}
                className={bayClasses}
                role="group"
                aria-label={categories[bayIndex]}
              >
                <span
                  className={`${styles.upright} ${styles.uprightLeft}`}
                  aria-hidden="true"
                >
                  <ETrackRail id={`e-track-${bayIndex}-l`} />
                </span>
                <span
                  className={`${styles.upright} ${styles.uprightRight}`}
                  aria-hidden="true"
                >
                  <ETrackRail id={`e-track-${bayIndex}-r`} />
                </span>

                <div className={styles.tray}>
                  <div className={styles.row}>
                    {bayBooks.map((book, bookIndex) => (
                      <BookSpine
                        key={book.id}
                        book={book}
                        isSelected={selectedBook?.id === book.id}
                        isLeaning={
                          bayIndex === 0 &&
                          bookIndex === 0 &&
                          bayBooks.length > 1
                        }
                        buttonRef={(node) => registerBookRef(book.id, node)}
                        onSelect={onSelectBook}
                        onKeyDown={onBookKeyDown}
                      />
                    ))}
                    {bayIndex % 2 === 1 ? (
                      <span className={styles.bookend} aria-hidden="true" />
                    ) : null}
                  </div>

                  <span className={styles.shelfLabel} aria-hidden="true">
                    {categories[bayIndex]}
                  </span>

                  <div className={styles.shelf} aria-hidden="true">
                    <span className={styles.shelfShadow} />
                    <FoldedShelfTray id={`tray-${bayIndex}`} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selectedBook ? (
        <BookDetailsDrawer book={selectedBook} onClose={onCloseDetails} />
      ) : null}
    </section>
  );
}
