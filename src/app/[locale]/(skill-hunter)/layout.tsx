export default function SkillHunterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="selection:bg-accent/10 min-h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      {children}
    </div>
  );
}
