import { formatDuration, formatEstimatedArrival } from '../utils/formatters';

export default function RouteCard({ route, isPrimary }) {
  const formattedEta = formatEstimatedArrival(route.estimated_arrival_time);
  const geometryPoints = route.geometry?.coordinates?.length ?? 0;

  return (
    <article className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-5 transition hover:border-slate-700">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-base font-semibold text-white">{route.route_name}</h4>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  isPrimary
                    ? 'border border-sky-500/30 bg-sky-500/15 text-sky-300'
                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {isPrimary ? 'Primary' : 'Alternative'}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-400">ID: {route.route_id}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-4 text-xs">
          <div>
            <dt className="text-slate-400">Distance</dt>
            <dd className="mt-1 text-sm font-semibold text-white">
              {route.distance_miles} mi
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.distance_meters).toLocaleString()} m
            </dd>
          </div>

          <div>
            <dt className="text-slate-400">Estimated Duration</dt>
            <dd className="mt-1 text-sm font-semibold text-white">
              {formatDuration(route.duration_minutes)}
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.duration_seconds).toLocaleString()} s
            </dd>
          </div>

          <div className="col-span-2">
            <dt className="text-slate-400">Preliminary ETA</dt>
            <dd className="mt-1 text-sm font-medium text-slate-100">
              {formattedEta || 'Not calculated (no departure time supplied)'}
            </dd>
            {route.estimated_arrival_time && (
              <dd className="mt-0.5 font-mono text-[11px] text-slate-500">
                {route.estimated_arrival_time}
              </dd>
            )}
          </div>
        </dl>
      </div>

      <div className="mt-4 border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
        GeoJSON LineString: {geometryPoints.toLocaleString()} coordinates
      </div>
    </article>
  );
}
