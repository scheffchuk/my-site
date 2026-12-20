import type { ComponentPropsWithoutRef } from "react";
import { MDXRemote, type MDXComponents } from "next-mdx-remote-client/rsc";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const mdxComponents: MDXComponents = {
  h1: ({ className, children, ...props }: ComponentPropsWithoutRef<"h1">) => (
    <h2
      className={cn(
        "text-accent-chrome mt-8 mb-3 scroll-mt-6 text-lg font-medium tracking-tight first:mt-0",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  ),
  h2: ({ className, children, ...props }: ComponentPropsWithoutRef<"h2">) => (
    <h2
      className={cn(
        "border-accent/20 text-accent-chrome mt-10 mb-3.5 scroll-mt-6 border-b pb-2 text-base font-medium tracking-tight first:mt-0",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  ),
  h3: ({ className, children, ...props }: ComponentPropsWithoutRef<"h3">) => (
    <h3
      className={cn(
        "text-foreground mt-7 mb-2.5 scroll-mt-6 text-sm font-medium tracking-tight",
        className,
      )}
      {...props}
    >
      {children}
    </h3>
  ),
  h4: ({ className, children, ...props }: ComponentPropsWithoutRef<"h4">) => (
    <h4
      className={cn("text-foreground mt-5 mb-2 text-sm font-medium", className)}
      {...props}
    >
      {children}
    </h4>
  ),
  p: ({ className, ...props }: ComponentPropsWithoutRef<"p">) => (
    <p
      className={cn(
        "text-foreground/85 my-3.5 text-sm leading-7 text-pretty sm:text-[15px]",
        className,
      )}
      {...props}
    />
  ),
  a: ({
    className,
    href,
    children,
    ...props
  }: ComponentPropsWithoutRef<"a">) => {
    const isExternal =
      typeof href === "string" &&
      (href.startsWith("http://") || href.startsWith("https://"));

    return (
      <a
        href={href}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className={cn(
          "text-accent-chrome decoration-accent/35 hover:decoration-accent focus-visible:ring-ring rounded-xs underline underline-offset-4 transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </a>
    );
  },
  ul: ({ className, ...props }: ComponentPropsWithoutRef<"ul">) => (
    <ul
      className={cn(
        "text-foreground/85 marker:text-accent-chrome-muted my-3.5 list-disc space-y-2 pl-5 text-sm leading-7 sm:text-[15px] [&_ul]:my-2",
        className,
      )}
      {...props}
    />
  ),
  ol: ({ className, ...props }: ComponentPropsWithoutRef<"ol">) => (
    <ol
      className={cn(
        "text-foreground/85 marker:text-accent-chrome-muted my-3.5 list-decimal space-y-2 pl-5 text-sm leading-7 sm:text-[15px] [&_ol]:my-2",
        className,
      )}
      {...props}
    />
  ),
  li: ({ className, ...props }: ComponentPropsWithoutRef<"li">) => (
    <li className={cn("pl-0.5 text-pretty", className)} {...props} />
  ),
  strong: ({ className, ...props }: ComponentPropsWithoutRef<"strong">) => (
    <strong
      className={cn("text-foreground font-medium", className)}
      {...props}
    />
  ),
  em: ({ className, ...props }: ComponentPropsWithoutRef<"em">) => (
    <em className={cn("italic", className)} {...props} />
  ),
  blockquote: ({
    className,
    ...props
  }: ComponentPropsWithoutRef<"blockquote">) => (
    <blockquote
      className={cn(
        "border-accent/40 text-muted-foreground my-4 border-l-2 pl-4 text-sm leading-7",
        className,
      )}
      {...props}
    />
  ),
  hr: ({ className, ...props }: ComponentPropsWithoutRef<"hr">) => (
    <hr className={cn("border-accent/20 my-8", className)} {...props} />
  ),
  pre: ({ className, ...props }: ComponentPropsWithoutRef<"pre">) => (
    <pre
      className={cn(
        "border-accent/20 bg-muted/40 text-foreground my-5 overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-relaxed [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs [&_code]:break-normal [&_code]:text-inherit",
        className,
      )}
      {...props}
    />
  ),
  code: ({ className, ...props }: ComponentPropsWithoutRef<"code">) => (
    <code
      className={cn(
        "border-accent/20 bg-muted/60 text-foreground rounded-xs border px-1.5 py-0.5 font-mono text-[0.82em] break-words",
        className,
      )}
      {...props}
    />
  ),
  table: ({ className, ...props }: ComponentPropsWithoutRef<"table">) => (
    <div className="border-accent/20 my-5 overflow-x-auto rounded-lg border">
      <table
        className={cn(
          "w-full border-collapse text-left text-xs sm:text-sm",
          className,
        )}
        {...props}
      />
    </div>
  ),
  thead: ({ className, ...props }: ComponentPropsWithoutRef<"thead">) => (
    <thead
      className={cn("border-accent/20 bg-muted/40 border-b", className)}
      {...props}
    />
  ),
  tbody: ({ className, ...props }: ComponentPropsWithoutRef<"tbody">) => (
    <tbody className={cn("divide-accent/20 divide-y", className)} {...props} />
  ),
  tr: ({ className, ...props }: ComponentPropsWithoutRef<"tr">) => (
    <tr className={cn("transition-colors", className)} {...props} />
  ),
  th: ({ className, ...props }: ComponentPropsWithoutRef<"th">) => (
    <th
      className={cn(
        "text-foreground px-3.5 py-2.5 font-medium whitespace-nowrap",
        className,
      )}
      {...props}
    />
  ),
  td: ({ className, ...props }: ComponentPropsWithoutRef<"td">) => (
    <td
      className={cn(
        "text-foreground/85 px-3.5 py-2.5 align-top tabular-nums",
        className,
      )}
      {...props}
    />
  ),
};

function MdxErrorFallback({ error }: { error: Error }) {
  return (
    <div className="border-destructive/40 bg-destructive/5 text-foreground rounded-lg border p-4 text-sm">
      <p className="font-medium">Unable to render documentation.</p>
      <p className="text-muted-foreground mt-1 font-mono text-xs">
        {error.message}
      </p>
    </div>
  );
}

export function PrototypeMdx({ source }: { source: string }) {
  return (
    <div className="min-w-0">
      <MDXRemote
        source={source}
        components={mdxComponents}
        options={{
          mdxOptions: {
            remarkPlugins: [remarkGfm],
            format: "mdx",
          },
        }}
        onError={MdxErrorFallback}
      />
    </div>
  );
}
