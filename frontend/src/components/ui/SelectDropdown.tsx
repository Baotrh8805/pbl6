import { Children, isValidElement, type ReactNode } from "react";
import { FilterDropdown, type FilterOption } from "./FilterDropdown";

interface SelectDropdownProps {
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
  id?: string;
  className?: string;
  "aria-label"?: string;
  icon?: string;
  lang?: string;
  disabled?: boolean;
  required?: boolean;
}

interface OptionProps {
  value?: string | number;
  label?: string;
  disabled?: boolean;
  children?: ReactNode;
}

/** Dùng khai báo option/optgroup của form để dựng menu chung với bộ lọc. */
export function SelectDropdown({
  value,
  onValueChange,
  children,
  className = "",
  "aria-label": ariaLabel,
  ...props
}: SelectDropdownProps) {
  const options: FilterOption[] = [];
  const collect = (nodes: ReactNode, group?: string, disabled = false) => {
    Children.forEach(nodes, (node) => {
      if (!isValidElement<OptionProps>(node)) return;
      if (node.type === "optgroup") {
        collect(node.props.children, node.props.label, disabled || node.props.disabled);
      } else if (node.type === "option") {
        const label = node.props.label ?? Children.toArray(node.props.children).join("");
        options.push({
          value: String(node.props.value ?? label),
          label,
          disabled: disabled || node.props.disabled,
          group,
        });
      }
    });
  };
  collect(children);

  return (
    <FilterDropdown
      {...props}
      fieldClassName={className}
      ariaLabel={ariaLabel}
      value={String(value)}
      options={options}
      onChange={onValueChange}
    />
  );
}
