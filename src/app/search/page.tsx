import { SearchView } from "@/components/search-view";

export const metadata = {
  title: "Search — MusicAPI",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return <SearchView initialQuery={q ?? ""} />;
}
