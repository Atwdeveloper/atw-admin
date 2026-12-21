"use client";

import { ArrowLeft, ExternalLink } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { PrimaryButton } from "../../components/engine/ui";

// Demo vacancy analytics dashboard. It is a self-contained HTML page with its
// own sample data (public/demo-dash/index.html), shown here in an iframe so it
// keeps its own styles and scripts apart from the admin panel.
const DASH_URL = "/demo-dash/index.html";

const DemoDash = () => {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-3 h-[calc(100vh-7rem)] min-h-[600px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Demo Dash</h1>
          <p className="text-sm text-gray-500">Vacancy analytics demo with sample data</p>
        </div>
        <div className="flex gap-2">
          <PrimaryButton tone="outline" icon={ArrowLeft} onClick={() => navigate("/admin/vacancies")}>
            Back to Vacancies
          </PrimaryButton>
          <PrimaryButton tone="outline" icon={ExternalLink} onClick={() => window.open(DASH_URL, "_blank", "noopener")}>
            Open Full Screen
          </PrimaryButton>
        </div>
      </div>
      <iframe src={DASH_URL} title="Demo Dash" className="flex-1 w-full rounded-xl border border-gray-200 bg-[#0b1120]" />
    </div>
  );
};

export default DemoDash;
