// Analytics Model: read-only statistics (FR 18). Shared by the Analytics components.
const { query } = require("../../shared/database");

// Semester of a timestamp: Fall (Sep-Jan), Spring (Feb-Jun), Summer (Jul-Aug).
const SEMESTER = ts => `
    CASE WHEN EXTRACT(MONTH FROM ${ts}) >= 9 THEN 'Fall ' || EXTRACT(YEAR FROM ${ts})
         WHEN EXTRACT(MONTH FROM ${ts}) = 1 THEN 'Fall ' || (EXTRACT(YEAR FROM ${ts}) - 1)
         WHEN EXTRACT(MONTH FROM ${ts}) <= 6 THEN 'Spring ' || EXTRACT(YEAR FROM ${ts})
         ELSE 'Summer ' || EXTRACT(YEAR FROM ${ts}) END`;

// FR 18.1: lost reports per period, how many were recovered, and the median
// hours from report to recovery.
async function recoveryByPeriod(period, from, to) {
    const bucket = period === "semester" ? SEMESTER("r.created_at") : "to_char(date_trunc('week', r.created_at), 'YYYY-MM-DD')";

    const result = await query(
        `SELECT ${bucket} AS period,
                MIN(r.created_at) AS starts,
                COUNT(*)::int AS reported,
                COUNT(*) FILTER (WHERE r.status = 'recovered')::int AS recovered,
                ROUND(100.0 * COUNT(*) FILTER (WHERE r.status = 'recovered') / NULLIF(COUNT(*), 0), 1)::float AS recovery_rate,
                ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM r.recovered_at - r.created_at) / 3600)
                       FILTER (WHERE r.recovered_at IS NOT NULL))::numeric, 1)::float AS median_hours
         FROM reports r
         WHERE r.report_type = 'lost' AND r.created_at >= $1 AND r.created_at < $2
         GROUP BY 1
         ORDER BY starts`,
        [from, to]
    );

    return result.rows.map(({ starts: _s, ...row }) => row);
}

async function totals(from, to) {
    const result = await query(
        `SELECT COUNT(*) FILTER (WHERE report_type = 'lost')::int AS lost_reports,
                COUNT(*) FILTER (WHERE report_type = 'found')::int AS found_reports,
                COUNT(*) FILTER (WHERE report_type = 'lost' AND status = 'recovered')::int AS recovered,
                ROUND(100.0 * COUNT(*) FILTER (WHERE report_type = 'lost' AND status = 'recovered')
                      / NULLIF(COUNT(*) FILTER (WHERE report_type = 'lost'), 0), 1)::float AS recovery_rate,
                ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM recovered_at - created_at) / 3600)
                       FILTER (WHERE report_type = 'lost' AND recovered_at IS NOT NULL))::numeric, 1)::float AS median_hours
         FROM reports
         WHERE created_at >= $1 AND created_at < $2`,
        [from, to]
    );

    return result.rows[0];
}

// FR 18.2: losses by building and hour of the day.
async function heatmap(from, to) {
    const result = await query(
        `SELECT COALESCE(NULLIF(building, ''), location) AS building,
                EXTRACT(HOUR FROM event_time_from)::int AS hour,
                COUNT(*)::int AS losses
         FROM reports
         WHERE report_type = 'lost' AND event_time_from IS NOT NULL
           AND event_date >= $1::date AND event_date < $2::date
         GROUP BY 1, 2
         ORDER BY 1, 2`,
        [from, to]
    );

    return result.rows;
}

async function topPlaces(from, to, limit) {
    const result = await query(
        `SELECT COALESCE(NULLIF(building, ''), location) AS building, COUNT(*)::int AS losses
         FROM reports
         WHERE report_type = 'lost' AND event_date >= $1::date AND event_date < $2::date
         GROUP BY 1
         ORDER BY losses DESC, building
         LIMIT $3`,
        [from, to, limit]
    );

    return result.rows;
}

// FR 18.3: unclaimed found items by age.
async function ageing() {
    const result = await query(
        `SELECT CASE WHEN age <= 7 THEN '0-7 days' WHEN age <= 30 THEN '8-30 days' ELSE 'over 30 days' END AS bucket,
                COUNT(*)::int AS items,
                COUNT(*) FILTER (WHERE at_desk)::int AS at_desk
         FROM (
             SELECT EXTRACT(DAY FROM now() - r.created_at) AS age, r.custody = 'at_desk' AS at_desk
             FROM reports r
             WHERE r.report_type = 'found' AND r.is_active = TRUE AND r.status IN ('open', 'matched', 'expired')
         ) items
         GROUP BY 1`
    );

    const buckets = ["0-7 days", "8-30 days", "over 30 days"];
    return buckets.map(bucket => result.rows.find(row => row.bucket === bucket) || { bucket, items: 0, at_desk: 0 });
}

async function oldestItems(limit) {
    const result = await query(
        `SELECT r.id, r.item_name, r.category, r.building, r.custody, r.created_at,
                EXTRACT(DAY FROM now() - r.created_at)::int AS days_unclaimed,
                d.label_code, d.shelf_location
         FROM reports r
         LEFT JOIN desk_items d ON d.report_id = r.id
         WHERE r.report_type = 'found' AND r.is_active = TRUE AND r.status IN ('open', 'matched', 'expired')
         ORDER BY r.created_at
         LIMIT $1`,
        [limit]
    );

    return result.rows;
}

// Live counters for the dashboards.
async function summary() {
    const result = await query(
        `SELECT (SELECT COUNT(*)::int FROM reports WHERE report_type = 'lost' AND status IN ('open', 'matched')) AS open_lost,
                (SELECT COUNT(*)::int FROM reports WHERE report_type = 'found' AND status IN ('open', 'matched')) AS open_found,
                (SELECT COUNT(*)::int FROM reports WHERE status = 'recovered' AND recovered_at > now() - interval '7 days') AS recovered_week,
                (SELECT COUNT(*)::int FROM claims WHERE status = 'pending') AS pending_claims,
                (SELECT COUNT(*)::int FROM handovers WHERE status = 'pending') AS pending_handovers,
                (SELECT COUNT(*)::int FROM disputes WHERE status = 'open') AS open_disputes,
                (SELECT COUNT(*)::int FROM desk_items WHERE status = 'stored') AS desk_stored,
                (SELECT COUNT(*)::int FROM disposal_requests WHERE status = 'pending') AS pending_disposals,
                (SELECT COUNT(*)::int FROM users WHERE review_locked = TRUE) AS accounts_in_review`
    );

    return result.rows[0];
}

module.exports = {
    recoveryByPeriod,
    totals,
    heatmap,
    topPlaces,
    ageing,
    oldestItems,
    summary
};
