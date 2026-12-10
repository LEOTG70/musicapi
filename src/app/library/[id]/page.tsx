import { notFound } from "next/navigation";
import { LibraryPlaylistView } from "@/components/library-playlist-view";

export const metadata = {
  title: "Playlist — MusicAPI",
};

export default async function LibraryPlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric <= 0) notFound();
  return <LibraryPlaylistView id={numeric} />;
}
