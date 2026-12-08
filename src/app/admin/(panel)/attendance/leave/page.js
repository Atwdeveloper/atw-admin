import { Suspense } from "react";
import Comp from "@/modules/admin/pages/attendanceV1/LeaveApplications";

// Reads ?vacancyApplicationId= (deep link from Manage Workers), so it sits in a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <Comp />
    </Suspense>
  );
}
