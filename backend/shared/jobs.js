// Runs the periodic jobs that services export, e.g. the Report Service's
// "expire reports open for 30 days" (FR 5.4).
// A service exports: jobs: [{ name, everyMinutes, run: async () => {...} }]
// Started by server.js; each job also runs once at start-up.
function startJobs(services) {
    const timers = [];

    for (const service of services) {
        for (const job of service.jobs || []) {
            const run = async () => {
                try {
                    const result = await job.run();

                    if (result) {
                        console.log(`[job] ${job.name}:`, result);
                    }
                } catch (error) {
                    console.error(`[job] ${job.name} failed:`, error.message);
                }
            };

            run();
            timers.push(setInterval(run, job.everyMinutes * 60 * 1000));
        }
    }

    return () => timers.forEach(clearInterval);
}

module.exports = {
    startJobs
};
