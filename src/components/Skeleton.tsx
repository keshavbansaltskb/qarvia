export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-xl ${className}`} aria-hidden="true" />;
}

export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-paper md:flex" role="status" aria-label="Loading your restaurant">
      <div className="hidden w-64 shrink-0 space-y-3 border-r border-line p-5 md:block">
        <Skeleton className="h-11 w-44" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-5 sm:p-8">
        <Skeleton className="h-10 w-56" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
