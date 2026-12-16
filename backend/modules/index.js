// The 10 services of the Level 1 container diagram, in one list.
// app.js mounts every service's router under /api.
module.exports = [
    require("./account"),     // SS1  Ahmed Mohamed
    require("./report"),      // SS2  Ahmed Mohamed
    require("./image"),       // SS3  Ahmed Ataf
    require("./match"),       // SS4  Ahmed Ataf
    require("./claim"),       // SS5  Youssef Ahmed Saad
    require("./message"),     // SS6  Ali Adel Ali
    require("./desk"),        // SS7  Ali Adel Ali
    require("./reward"),      // SS8  Youssef Ahmed Saad
    require("./analytics"),   // SS9  Mahmoud Ahmed
    require("./governance")   // SS10 Mahmoud Ahmed
];
