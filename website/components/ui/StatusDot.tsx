import React from "react";

export interface StatusDotProps {
  status: "online" | "offline" | "checking";
  className?: string;
  style?: React.CSSProperties;
}

export const StatusDot: React.FC<StatusDotProps> = ({ status, className = "", style }) => {
  return <span className={`status-dot ${status} ${className}`.trim()} style={style} />;
};
