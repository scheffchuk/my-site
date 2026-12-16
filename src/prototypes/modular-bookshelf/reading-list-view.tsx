import { BookCover } from "./book-cover";
import styles from "./modular-bookshelf.module.css";
import { formatBookMeta } from "./spine-layout";
import type { LibraryBook, ShelfCategory } from "./types";

interface ReadingListViewProps {
  categories: readonly ShelfCategory[];
  bays: readonly (readonly LibraryBook[])[];
}

export function ReadingListView({ categories, bays }: ReadingListViewProps) {
  return (
    <div aria-label="Reading list">
      {categories.map((category, bayIndex) => {
        const entries = bays[bayIndex] ?? [];
        const printed = entries.filter((book) => book.format === "Print");
        const audio = entries.filter((book) => book.format === "Audio");
        const ordered = [...printed, ...audio];

        return (
          <section key={category} className={styles.section}>
            <h2 className={styles.sectionHeading}>{category}</h2>
            {ordered.map((book) => {
              const metaLine = [
                book.format === "Audio" ? "Audiobook" : undefined,
                formatBookMeta(book),
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <article
                  key={book.id}
                  className={`${styles.listEntry} ${styles.withCover}`}
                >
                  <BookCover book={book} />
                  <div className="min-w-0">
                    <p className={styles.eyebrow}>{book.author}</p>
                    <h3 className={styles.entryTitle}>
                      {book.url ? (
                        <a
                          href={book.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {book.title}
                        </a>
                      ) : (
                        book.title
                      )}
                    </h3>
                    {metaLine ? (
                      <p className={styles.meta}>{metaLine}</p>
                    ) : null}
                    <p className={styles.description}>{book.description}</p>
                  </div>
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
