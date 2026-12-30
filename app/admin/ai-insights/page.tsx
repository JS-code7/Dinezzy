import { Suspense } from "react";
import { connection } from "next/server";
import { AiInsightsWorkspace } from "@/components/admin/ai-insights-workspace";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { sampleIngredients } from "@/lib/admin/fixtures/ingredients";
import { sampleConsumption, sampleDemandForecast, sampleDishTrends, sampleRecommendations, sampleWaste } from "@/lib/admin/fixtures/insights";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "AI Insights" };

async function AiInsightsData() {
  await connection();
  return guardAdminPage("ai_insights:read", "AI Insights", "/admin/ai-insights", () => (
    <AiInsightsWorkspace
      demand={sampleDemandForecast}
      recommendations={sampleRecommendations}
      ingredients={sampleIngredients}
      consumption={sampleConsumption}
      waste={sampleWaste}
      trends={sampleDishTrends}
    />
  ));
}

export default function AdminAiInsightsPage() {
  return (
    <>
      <PageHeader
        title="AI insights"
        description="Demand and stock forecasts built from order history and recipe mapping. Forecasts are estimates, not guarantees."
      />
      <SampleDataNotice>
        Forecasts, stock and waste figures are hand-written samples. Nothing here was produced by a live model.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading insights…</p>}>
        <AiInsightsData />
      </Suspense>
    </>
  );
}
