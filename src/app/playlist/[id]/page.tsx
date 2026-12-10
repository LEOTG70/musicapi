import { CatalogCollectionView } from "@/components/catalog-collection-view";

export default async function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CatalogCollectionView id={id} kind="playlist" />;
}
