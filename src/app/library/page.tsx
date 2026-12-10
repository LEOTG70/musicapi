import { LibraryView } from "@/components/library-view";

export const metadata = {
  title: "Library — MusicAPI",
};

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <LibraryView initialTab={tab ?? "playlists"} />;
}
