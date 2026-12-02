/** Route-level wrapper (Server Component — zero client JS overhead). */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
