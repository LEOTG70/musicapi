import { CatalogCollectionView } from "@/components/catalog-collection-view";

export default async function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CatalogCollectionView id={id} kind="album" />;
}
