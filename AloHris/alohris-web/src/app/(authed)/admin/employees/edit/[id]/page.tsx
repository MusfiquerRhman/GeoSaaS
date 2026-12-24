import { EmployeeEditor } from "../../EmployeeEditor";
export default async function EditEmployee({ params }: { params: Promise<{ id: string }> }) {
  return <EmployeeEditor id={(await params).id} />;
}
