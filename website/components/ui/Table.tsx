import React from "react";

export interface TableProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const Table: React.FC<TableProps> = ({ children, className = "", style }) => {
  return (
    <div className="table-wrap">
      <table
        className={`data-table ${className}`.trim()}
        style={style}
      >
        {children}
      </table>
    </div>
  );
};

export const Thead: React.FC<TableProps> = ({ children, className = "", style }) => {
  return (
    <thead
      style={style}
      className={className}
    >
      {children}
    </thead>
  );
};

export const Tbody: React.FC<TableProps> = ({ children, className = "", style }) => {
  return <tbody style={style} className={className}>{children}</tbody>;
};

export const Tr: React.FC<React.HTMLAttributes<HTMLTableRowElement>> = ({
  children,
  className = "",
  style,
  ...props
}) => {
  return (
    <tr
      style={style}
      className={className}
      {...props}
    >
      {children}
    </tr>
  );
};

export const Th: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({
  children,
  className = "",
  style,
  ...props
}) => {
  return (
    <th
      style={style}
      className={className}
      {...props}
    >
      {children}
    </th>
  );
};

export const Td: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  children,
  className = "",
  style,
  ...props
}) => {
  return (
    <td
      style={style}
      className={className}
      {...props}
    >
      {children}
    </td>
  );
};

