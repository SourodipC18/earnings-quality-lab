import type { ReactNode } from 'react';
import type { InspectedFigure } from './ProvenanceDrawer';

interface ClickableFigureProps {
  figure: InspectedFigure;
  onInspect: (figure: InspectedFigure) => void;
  children: ReactNode;
  className?: string;
  title?: string;
}

export function ClickableFigure({
  figure,
  onInspect,
  children,
  className = '',
  title,
}: ClickableFigureProps) {
  return (
    <button
      type="button"
      className={`clickable-figure ${className}`}
      onClick={() => onInspect(figure)}
      title={title ?? `Inspect provenance for ${figure.label} (${figure.fiscalPeriod})`}
    >
      {children}
    </button>
  );
}
