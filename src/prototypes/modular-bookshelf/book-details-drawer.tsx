import { Button } from "@ui-sdk/react/button";
import { ArrowUpRight, X } from "lucide-react";
import { BookCover } from "./book-cover";
import styles from "./modular-bookshelf.module.css";
import { formatBookMeta } from "./spine-layout";
import type { LibraryBook } from "./types";

interface BookDetailsDrawerProps {
  book: LibraryBook;
  onClose: () => void;
}

export function BookDetailsDrawer({ book, onClose }: BookDetailsDrawerProps) {
  const metaLine = [
    book.category,
    book.format === "Audio" ? "Audiobook" : "Print",
    formatBookMeta(book),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={styles.entryDetails}
      aria-label="Selected book"
      aria-live="polite"
    >
      <Button
        className={styles.closeButton}
        aria-label="Close details"
        onClick={onClose}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>

      <BookCover book={book} />

      <div className="min-w-0">
        <p className={styles.eyebrow}>{book.author}</p>
        <h3 className={styles.entryTitle}>{book.title}</h3>
        <p className={styles.meta}>{metaLine}</p>
        <p className={styles.description}>{book.description}</p>
        {book.url ? (
          <a
            className={styles.moreLink}
            href={book.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>View book</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </div>
  );
}
