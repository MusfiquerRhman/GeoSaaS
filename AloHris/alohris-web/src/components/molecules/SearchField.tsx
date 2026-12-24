import { Search } from "lucide-react";
import { Input } from "../atoms/Input";
export function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field-control search">
      <Search size={18} />
      <Input
        type="search"
        aria-label="Find employees"
        value={value}
        placeholder="Search by name or number"
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  );
}
