import React from "react";

export interface TableProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const Table: React.FC<TableProps> = ({ children, className = "", style }) => {
  return (
    <div style={{ width: "100%", overflowX: "auto", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" }}>
      <table
        className={`data-table ${className}`.trim()}
        style={{
          width: "100%",
          borderCollapse: "collapse",
          textAlign: "left",
          fontSize: "0.875rem",
          backgroundColor: "#FFFFFF",
          ...style,
        }}
      >
        {children}
      </table>
    </div>
  );
};

export const Thead: React.FC<TableProps> = ({ children, className = "", style }) => {
  return (
    <thead
      style={{
        backgroundColor: "var(--color-surface)",
        borderBottom: "1px solid var(--color-border)",
        color: "var(--color-text-secondary)",
        fontSize: "0.75rem",
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        ...style,
      }}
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
      style={{
        borderBottom: "1px solid var(--color-border)",
        transition: "background-color 0.1s ease",
        ...style,
      }}
      className={className}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = "var(--color-surface)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = "transparent";
      }}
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
      style={{
        padding: "0.75rem 1rem",
        fontWeight: 600,
        ...style,
      }}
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
      style={{
        padding: "0.875rem 1rem",
        color: "var(--color-text)",
        ...style,
      }}
      className={className}
      {...props}
    >
      {children}
    </td>
  );
};

