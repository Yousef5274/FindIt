// Runs the periodic jobs that services export, e.g. the Report Service's
// "expire reports open for 30 days" (FR 5.4).
// A service exports: jobs: [{ name, everyMinutes, run: async () => {...} }]
//   startJobs    a long-running server (server.js): each job on its own timer,
//                plus once at start-up
//   runJobsOnce  serverless (Vercel): every job once, called by the daily cron
//                route GET /api/cron/jobs (see app.js and vercel.json)

async function runJob(job) {
    try {
        const result = await job.run();

        if (result) {
            console.log(`[job] ${job.name}:`, result);
        }

        return { name: job.name, ok: true, result: result ?? null };
    } catch (error) {
        console.error(`[job] ${job.name} failed:`, error.message);
        return { name: job.name, ok: false, error: error.message };
    }
}

function startJobs(services) {
    const timers = [];

    for (const service of services) {
        for (const job of service.jobs || []) {
            runJob(job);
            timers.push(setInterval(() => runJob(job), job.everyMinutes * 60 * 1000));
        }
    }

    return () => timers.forEach(clearInterval);
}

// One after the other, so they do not compete for database connections.
async function runJobsOnce(services) {
    const results = [];

    for (const service of services) {
        for (const job of service.jobs || []) {
            results.push(await runJob(job));
        }
    }

    return results;
}

module.exports = {
    startJobs,
    runJobsOnce
};
