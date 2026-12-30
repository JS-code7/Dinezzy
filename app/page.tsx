import { notFound } from "next/navigation";
import { SeatingFlow } from "@/components/seating/seating-flow";
import { demoRestaurant } from "@/lib/data/demo-data";
import { isDemoData, repository } from "@/lib/data/repository";
import { tableStore } from "@/lib/data/table-store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const restaurant = await repository.getRestaurant(demoRestaurant.slug);
  if (!restaurant) notFound();
  const tables = tableStore.listPublicTables(restaurant.slug);

  return (
    <SeatingFlow
      restaurant={{
        slug: restaurant.slug,
        name: restaurant.name,
        tagline: restaurant.tagline,
        logoUrl: restaurant.logoUrl,
        coverImageUrl: restaurant.coverImageUrl,
        maxPartySize: restaurant.maxPartySize,
      }}
      initialTables={tables}
      demoMode={isDemoData}
    />
  );
}
