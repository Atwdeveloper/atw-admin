"use client";

import { useEffect, useState } from "react";
import { Briefcase } from "lucide-react";
import { useNavigate, useParams } from "@/lib/navigation";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getVacancyAPI } from "../../../../api/adminV1/vacancyAPI";
import VacancyForm from "../../components/vacancyV1/VacancyForm";
import { AccessDenied, PageLoader, StatusBadge, showApiError } from "../../components/engine/ui";
import { VACANCY_STATUS_META } from "../../utils/engineMeta";

const VacancyFormPage = ({ mode = "create" }) => {
  const isEdit = mode === "edit";
  const { id: vacancyId } = useParams();
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [vacancy, setVacancy] = useState(null);

  useEffect(() => {
    if (!isEdit || !vacancyId) return;
    getVacancyAPI(vacancyId)
      .then(setVacancy)
      .catch((error) => {
        showApiError(error, "Could not load vacancy");
        navigate("/admin/vacancies");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, vacancyId]);

  if (permLoading) return <PageLoader />;
  if (!hasPermission("vacancy", isEdit ? "edit" : "create"))
    return (
      <AccessDenied
        icon={Briefcase}
        message={`You don't have permission to ${isEdit ? "edit" : "create"} vacancies.`}
        backTo="/admin/vacancies"
        backLabel="Go Back to Vacancy Listing"
      />
    );
  if (isEdit && !vacancy) return <PageLoader />;

  return (
    <div className="p-4 w-full overflow-y-auto">
      <h1 className="text-2xl font-semibold text-slate-800 mb-2 flex items-center gap-3 flex-wrap">
        {isEdit ? `Edit Vacancy ${vacancy.vacancyCode}` : "Add New Vacancy"}
        {isEdit && <StatusBadge meta={VACANCY_STATUS_META} value={vacancy.status} />}
      </h1>
      <p className="text-sm text-slate-500">
        {isEdit
          ? "Every field is saved together. Locked fields keep their current value."
          : "The vacancy is created as a Draft — you're posting on the company's behalf. Publish it once it's ready."}
      </p>
      <VacancyForm mode={mode} vacancy={vacancy} />
    </div>
  );
};

export default VacancyFormPage;
