function analyzeLogs(){

    const file = document.getElementById("fileInput").files[0];

    if(!file){
        alert("Upload CSV first");
        return;
    }

    const reader = new FileReader();

    reader.onload = function(e){

        const text = e.target.result;
        const rows = parseCSV(text);

        if(rows.length < 2){
            alert("Invalid CSV");
            return;
        }

        const headers = rows[0];

        const timeIndex = findColumn(headers, [
            "_time","time","timestamp"
        ]);

        const rawIndex = findColumn(headers, [
            "therest","_raw","message","log"
        ]);

        const results = [];

        for(let i=1;i<rows.length;i++){

            const row = rows[i];

            const time =
                timeIndex >= 0 && row[timeIndex]
                ? formatDate(row[timeIndex])
                : "-";

            const msg =
                rawIndex >= 0
                ? row[rawIndex]
                : row.join(" ");

            const flowId = extractFlowId(msg);

            if(!flowId) continue;

            const action = detectAction(msg);
            const error = detectError(msg);

            results.push({
                time,
                flowId,
                action,
                error
            });
        }

        displayTimeline(results);
        displayGrouped(results);
        displaySummary(results);
    };

    reader.readAsText(file);
}


/* ==============================
   CSV PARSER
============================== */
function parseCSV(text){

    const lines = text.split(/\r?\n/);
    const rows = [];

    for(let line of lines){

        if(!line.trim()) continue;

        let row = [];
        let current = "";
        let inQuotes = false;

        for(let i=0;i<line.length;i++){

            const char = line[i];

            if(char === '"'){
                inQuotes = !inQuotes;
            }
            else if(char === "," && !inQuotes){
                row.push(current);
                current = "";
            }
            else{
                current += char;
            }
        }

        row.push(current);
        rows.push(row);
    }

    return rows;
}


/* ==============================
   FIND COLUMN
============================== */
function findColumn(headers,names){

    const lower = headers.map(h => h.toLowerCase());

    for(let name of names){

        const index = lower.findIndex(h => h.includes(name));

        if(index >= 0) return index;
    }

    return -1;
}


/* ==============================
   DATE FORMAT
============================== */
function formatDate(value){

    const d = new Date(value);

    if(isNaN(d)) return value;

    return d.toLocaleString();
}


/* ==============================
   FLOW ID
   15 + 18 same
============================== */
function extractFlowId(msg){

    const ids = msg.match(/\b[a-zA-Z0-9]{15,18}\b/g);

    if(!ids) return "";

    for(let id of ids){

        if(id.startsWith("301")){
            return normalizeSalesforceId(id);
        }
    }

    return "";
}

function normalizeSalesforceId(id){

    if(id.length === 18){
        return id.substring(0,15);
    }

    return id;
}


/* ==============================
   ACTION DETECTOR
============================== */
function detectAction(msg){

    const lower = msg.toLowerCase();

    // Detect action + token like:
    // FastUpdate A-202604-XYZ
    let dynamic = msg.match(
        /\b([A-Z][a-zA-Z]+)\s*[`'"]?([A-Z]-[A-Za-z0-9\-_]+)/i
    );

    if(dynamic){
        return dynamic[1] + " (" + dynamic[2] + ")";
    }

    if(lower.includes("start")) return "Started";
    if(lower.includes("begin")) return "Started";

    if(lower.includes("finish")) return "Finished";
    if(lower.includes("complete")) return "Completed";

    if(lower.includes("insert")) return "Inserted";
    if(lower.includes("delete")) return "Deleted";

    if(lower.includes("update")) return "Updated";

    if(lower.includes("error")) return "Failed";
    if(lower.includes("fail")) return "Failed";
    if(lower.includes("exception")) return "Failed";

    return "Executed";
}


/* ==============================
   ERROR
============================== */
function detectError(msg){

    const lower = msg.toLowerCase();

    if(
        lower.includes("error") ||
        lower.includes("exception") ||
        lower.includes("failed") ||
        lower.includes("fatal")
    ){
        return "Yes";
    }

    return "No";
}


/* ==============================
   TIMELINE
============================== */
function displayTimeline(results){

    const tbody = document.querySelector("#resultTable tbody");
    tbody.innerHTML = "";

    results.sort((a,b)=>
        new Date(a.time) - new Date(b.time)
    );

    results.forEach(r => {

        tbody.innerHTML += `
        <tr>
            <td>${r.time}</td>
            <td>${r.flowId}</td>
            <td>${r.action}</td>
            <td>${r.error}</td>
        </tr>
        `;
    });
}


/* ==============================
   GROUPED VIEW
============================== */
function displayGrouped(results){

    const div =
        document.getElementById("groupedResults");

    let grouped = {};

    results.forEach(r => {

        if(!grouped[r.flowId]){
            grouped[r.flowId] = [];
        }

        grouped[r.flowId].push(r);
    });

    let html = "";

    for(let id in grouped){

        html += `<div class="flowCard">`;
        html += `<h3>${id}</h3>`;

        grouped[id].forEach(item => {

            html += `
            <div class="eventLine">
                ${item.time} → ${item.action}
                ${item.error === "Yes"
                    ? '<span class="error"> ❌</span>'
                    : ''
                }
            </div>
            `;
        });

        html += `</div>`;
    }

    div.innerHTML = html;
}


/* ==============================
   SUMMARY
============================== */
function displaySummary(results){

    const total = results.length;
    const errors =
        results.filter(x => x.error === "Yes").length;

    document.getElementById("summary").innerHTML =
        "Total Events: " + total +
        " | Errors: " + errors;
}