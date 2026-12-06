import { INDIA_MAP_VIEWBOX, INDIA_STATE_PATHS } from './indiaStatesData';

export interface StateHeat {
  state: string;
  growthPct: number;
  index?: number;
}

function heatFill(growthPct: number | undefined): string {
  if (growthPct == null) return '#ECEAE4';
  if (growthPct >= 55) return '#136B58';
  if (growthPct >= 42) return '#1F8C73';
  if (growthPct >= 30) return '#49A68B';
  if (growthPct >= 18) return '#9CCBB9';
  return '#DCEAE3';
}

export function IndiaMap({
  states,
  selectedState,
  onSelectState,
  className,
}: {
  states: StateHeat[];
  selectedState?: string | null;
  onSelectState?: (state: string) => void;
  className?: string;
}) {
  const mapByName = new Map<string, StateHeat>();
  for (const s of states) mapByName.set(s.state.toLowerCase(), s);

  return (
    <svg
      viewBox={INDIA_MAP_VIEWBOX}
      role="img"
      aria-label="India regional demand map"
      className={className ?? 'h-auto w-full max-w-[230px]'}
    >
      {Object.entries(INDIA_STATE_PATHS).map(([name, d]) => {
        const hit = mapByName.get(name.toLowerCase());
        const isSel = selectedState?.toLowerCase() === name.toLowerCase();
        return (
          <path
            key={name}
            d={d}
            fill={heatFill(hit?.growthPct)}
            stroke={isSel ? '#111618' : '#FFFFFF'}
            strokeWidth={isSel ? 1.4 : 0.45}
            className="cursor-pointer transition-opacity hover:opacity-85"
            onClick={() => onSelectState?.(name)}
          >
            <title>{hit ? `${name}: +${hit.growthPct}%` : name}</title>
          </path>
        );
      })}
    </svg>
  );
}
