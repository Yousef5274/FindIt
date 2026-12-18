// Demo data: one account for every user type, reward items and a few reports.
//   npm run seed
// Safe to run again: accounts are updated in place and the demo reports
// are only added once.
//
// Demo accounts (password = SEED_PASSWORD in .env, see .env.example):
//   owner.demo@<domain>       Student (Owner)      - has a lost report
//   finder.demo@<domain>      Student (Finder)     - has found reports and points
//   guard.demo@<domain>       Security Officer     - desk pages
//   supervisor.demo@<domain>  Security Supervisor  - desk + analytics + governance pages
const bcrypt = require("bcryptjs");
const { pool } = require("../shared/database");
const { encrypt } = require("../shared/crypto");

const domain = process.env.UNIVERSITY_EMAIL_DOMAIN || "aiu.edu.eg";
const password = process.env.SEED_PASSWORD;

const accounts = [
    // demo student IDs (used by "Forgot password"); staff accounts have none
    { key: "owner", fullName: "Sara Hassan", faculty: "Engineering", role: "student", studentId: "DEMO-OWNER" },
    { key: "finder", fullName: "Omar Khaled", faculty: "Computer Science", role: "student", studentId: "DEMO-FINDER" },
    { key: "guard", fullName: "Mostafa Adel", faculty: "Campus Security", role: "guard", studentId: null },
    { key: "supervisor", fullName: "Mona Ibrahim", faculty: "Campus Security", role: "supervisor", studentId: null }
];

const rewardItems = [
    ["Cafeteria voucher (50 EGP)", "One meal at the main cafeteria", 100, 20],
    ["Printing credit (50 pages)", "Black-and-white printing at the library", 60, 30],
    ["Bookstore discount (15%)", "One purchase at the campus bookstore", 150, 10]
];

async function upsertAccount(client, account, passwordHash) {
    const email = `${account.key}.demo@${domain}`;
    const displayName = account.fullName.split(" ")[0];

    const result = await client.query(
        `INSERT INTO users (full_name, display_name, email, password_hash, faculty, role, student_id, is_verified)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT (email) DO UPDATE
             SET full_name = EXCLUDED.full_name,
                 display_name = EXCLUDED.display_name,
                 password_hash = EXCLUDED.password_hash,
                 faculty = EXCLUDED.faculty,
                 role = EXCLUDED.role,
                 student_id = EXCLUDED.student_id,
                 is_verified = TRUE,
                 is_active = TRUE,
                 failed_login_count = 0,
                 locked_until = NULL
         RETURNING id`,
        [account.fullName, displayName, email, passwordHash, account.faculty, account.role, account.studentId]
    );

    return result.rows[0].id;
}

async function insertReport(client, report) {
    const result = await client.query(
        `INSERT INTO reports (
            user_id, report_type, item_name, category, color, brand, description,
            private_detail, location, building, floor, event_date,
            event_time_from, event_time_to, custody
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                 CURRENT_DATE - $12::int, $13, $14, $15)
         RETURNING id`,
        [
            report.userId, report.type, report.name, report.category, report.color,
            report.brand, report.description, encrypt(report.hiddenDetail),
            report.location, report.building, report.floor, report.daysAgo,
            report.from, report.to, report.custody || null
        ]
    );

    const reportId = result.rows[0].id;

    if (report.image) {
        await client.query(
            `INSERT INTO report_images (report_id, image_url, is_primary, exif_removed)
             VALUES ($1, $2, TRUE, TRUE)`,
            [reportId, report.image]
        );
    }

    return reportId;
}

async function seed() {
    if (!password || password.length < 8 || password === "change-me") {
        throw new Error("Set SEED_PASSWORD (8+ characters, not the example value) in backend/.env first.");
    }

    const client = await pool.connect();
    let released = false;

    try {
        await client.query("BEGIN");

        const passwordHash = await bcrypt.hash(password, 12);
        const ids = {};

        for (const account of accounts) {
            ids[account.key] = await upsertAccount(client, account, passwordHash);
        }

        for (const [name, description, cost, stock] of rewardItems) {
            await client.query(
                `INSERT INTO reward_items (name, description, cost_points, stock)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (name) DO NOTHING`,
                [name, description, cost, stock]
            );
        }

        const existing = await client.query(
            "SELECT COUNT(*)::int AS count FROM reports WHERE user_id = $1",
            [ids.finder]
        );

        if (existing.rows[0].count === 0) {
            const found = [
                {
                    userId: ids.finder, type: "found", name: "Wireless Headphones",
                    category: "Electronics", color: "Black", brand: "Sony",
                    description: "Black wireless headphones found near the reading area.",
                    location: "University Library", building: "Library", floor: "Ground Floor",
                    daysAgo: 2, from: "10:00", to: "12:00", custody: "with_finder",
                    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700"
                },
                {
                    userId: ids.finder, type: "found", name: "Student Backpack",
                    category: "Bags", color: "Navy blue", brand: "Nike",
                    description: "A dark blue backpack left outside a lecture room.",
                    location: "Main Building", building: "Main Building", floor: "Second Floor",
                    daysAgo: 2, from: "13:00", to: "15:00", custody: "with_finder",
                    image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=700"
                },
                {
                    userId: ids.guard, type: "found", name: "Smart Watch",
                    category: "Electronics", color: "Silver", brand: "Apple",
                    description: "Silver smartwatch found on a cafeteria table.",
                    location: "Cafeteria", building: "Cafeteria", floor: "Ground Floor",
                    daysAgo: 3, from: "12:00", to: "14:00", custody: "at_desk",
                    image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700"
                },
                {
                    userId: ids.finder, type: "found", name: "Notebook",
                    category: "Books & Stationery", color: "Green", brand: null,
                    description: "Green notebook with a plain cover, found in a lecture hall.",
                    location: "Lecture Hall", building: "Lecture Hall", floor: "First Floor",
                    daysAgo: 4, from: "09:00", to: "11:00", custody: "with_finder",
                    image: "https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=700"
                }
            ];

            const foundIds = [];
            for (const report of found) {
                foundIds.push(await insertReport(client, report));
            }

            // The smart watch was handed in at the security desk (FR 14.1, 14.2).
            await client.query(
                `INSERT INTO desk_items (report_id, label_code, shelf_location, logged_by)
                 VALUES ($1, 'FI-DEMO-0001', 'Shelf A-3', $2)`,
                [foundIds[2], ids.guard]
            );

            // The owner lost headphones; the hidden detail is stored encrypted.
            await insertReport(client, {
                userId: ids.owner, type: "lost", name: "Sony headphones",
                category: "Electronics", color: "Black", brand: "Sony",
                description: "Black Sony over-ear headphones, lost while studying in the library.",
                hiddenDetail: "Small scratch shaped like an X on the left ear cup",
                location: "University Library", building: "Library", floor: "Ground Floor",
                daysAgo: 2, from: "09:00", to: "11:00"
            });

            // Points history for the finder, for the rewards page and leaderboard.
            await client.query(
                `INSERT INTO rewards (user_id, points, reason)
                 VALUES ($1, 50, 'Verified return: water bottle'),
                        ($1, 70, 'Verified return: calculator')`,
                [ids.finder]
            );
            await client.query(
                "UPDATE users SET points = 120 WHERE id = $1",
                [ids.finder]
            );
            await client.query(
                `INSERT INTO user_badges (user_id, badge_id)
                 SELECT $1, id FROM badges WHERE name = 'First Return'
                 ON CONFLICT DO NOTHING`,
                [ids.finder]
            );

            console.log("Demo reports, desk item and points added.");
        } else {
            console.log("Demo reports already exist, skipped.");
        }

        // The finder's hidden verification detail on the headphones, so a
        // claim by the owner is checked automatically (FR 12.2). Added once.
        await client.query(
            `UPDATE reports SET private_detail = $2
             WHERE user_id = $1 AND report_type = 'found' AND item_name = 'Wireless Headphones'
               AND private_detail IS NULL`,
            [ids.finder, encrypt("X-shaped scratch on the left ear cup")]
        );

        await client.query("COMMIT");
        client.release();
        released = true;

        // Run the matcher once, so the owner sees the match for her headphones (FR 11).
        process.env.OCR_ENABLED = "false";
        const match = require("../modules/match");
        const checked = await match.candidate.rematchOpen(30);
        console.log(`Matching run for ${checked} open lost report(s).`);

        console.log("Demo accounts ready:");
        for (const account of accounts) {
            console.log(`  ${account.role.padEnd(10)} ${account.key}.demo@${domain}`);
        }
        console.log("Password: the SEED_PASSWORD value in backend/.env");
    } catch (error) {
        if (!released) await client.query("ROLLBACK");
        throw error;
    } finally {
        if (!released) client.release();
    }
}

seed()
    .catch(error => {
        console.error("SEED FAILED:", error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
