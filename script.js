/* ==========================================================
   SALESFORCE SPLUNK ANALYZER
   STRICT MODE
   - If no valid time => skip row
   - If no real Salesforce ID => skip row
   - No placeholder IDs
   - Only meaningful rows shown
========================================================== */

let globalResults = [];
let groupedCache = {};

/* ==========================================================
   MAIN
========================================================== */
function analyzeLogs(){

const file = document.getElementById("fileInput").files[0];

if(!file){
alert("Upload CSV first");
return;
}

showLoading("Processing CSV...");

const reader = new FileReader();

reader.onload = function(e){

setTimeout(()=>{

const rows = parseCSV(e.target.result);

if(rows.length < 2){
hideLoading();
alert("Invalid CSV");
return;
}

processRows(rows);

},50);

};

reader.readAsText(file);
}

/* ==========================================================
   PROCESS
========================================================== */
function processRows(rows){

const headers = rows[0];

const timeIndex = findColumn(headers,[
"_time","time","timestamp","date"
]);

const rawIndex = findColumn(headers,[
"therest","_raw","message","log","detail"
]);

const results = [];

for(let i=1;i<rows.length;i++){

const row = rows[i];
if(!row) continue;

const fullText = row.join(" ");

const msg =
rawIndex >=0 && row[rawIndex]
? String(row[rawIndex])
: fullText;

/* Skip empty rows */
if(!msg.trim()) continue;

/* STRICT TIME */
const rawTime =
timeIndex >=0 && row[timeIndex]
? row[timeIndex]
: "";

const time = formatDate(rawTime);

/* if invalid time skip */
if(time === "-") continue;

/* STRICT ID REQUIRED */
const info = detectAutomation(fullText);

/* If no valid ID skip row */
if(info.id === "-") continue;

const action = detectAction(fullText);
const error = detectError(fullText);
const errorDetails =
error==="Yes"
? extractError(fullText)
: "-";

results.push({
time,
type:info.type,
name:info.name,
id:info.id,
action,
error,
errorDetails
});

}

globalResults = results;

renderSummary(results);
renderTable(results);
prepareGrouped(results);

hideLoading();
}

/* ==========================================================
   CSV
========================================================== */
function parseCSV(text){

const lines = text.split(/\r?\n/);
const rows = [];

for(let line of lines){

if(!line.trim()) continue;

let row = [];
let cur = "";
let quote = false;

for(let i=0;i<line.length;i++){

const ch = line[i];

if(ch === '"'){
quote = !quote;
}
else if(ch === "," && !quote){
row.push(cur);
cur = "";
}
else{
cur += ch;
}
}

row.push(cur);
rows.push(row);
}

return rows;
}

/* ==========================================================
   FIND COLUMN
========================================================== */
function findColumn(headers,names){

const lower =
headers.map(x =>
String(x).toLowerCase()
);

for(let n of names){

const idx =
lower.findIndex(h =>
h.includes(n)
);

if(idx >=0) return idx;
}

return -1;
}

/* ==========================================================
   DATE
========================================================== */
function formatDate(v){

if(!v || !String(v).trim()) return "-";

const d = new Date(v);

if(isNaN(d)) return "-";

return d.toLocaleString();
}

/* ==========================================================
   DETECT AUTOMATION + REAL IDS ONLY
========================================================== */
function detectAutomation(text){

text = String(text || "");

/* Salesforce IDs only */
const ids =
text.match(/\b(301|01p|01q|707)[a-zA-Z0-9]{12,15}\b/g) || [];

for(let id of ids){

const shortId =
id.length===18
? id.substring(0,15)
: id;

const prefix =
shortId.substring(0,3).toLowerCase();

if(prefix==="301"){
return {
type:"Flow",
name:extractFlowName(text),
id:shortId
};
}

if(prefix==="01p"){
return {
type:"Apex",
name:extractApexName(text),
id:shortId
};
}

if(prefix==="01q"){
return {
type:"Trigger",
name:extractTriggerName(text),
id:shortId
};
}

if(prefix==="707"){
return {
type:"Batch",
name:"Async Job",
id:shortId
};
}
}

return {
type:"Unknown",
name:"-",
id:"-"
};
}

/* ==========================================================
   NAMES
========================================================== */
function extractFlowName(text){

let m;

m = text.match(
/(AutoLaunchedFlow|RecordAfterSave|RecordBeforeSave)/i
);
if(m) return m[1];

return "Flow";
}

function extractApexName(text){

let m;

m = text.match(
/Class\.([A-Za-z0-9_]+)/i
);

if(m) return m[1];

return "Apex";
}

function extractTriggerName(text){

let m;

m = text.match(
/Trigger\.([A-Za-z0-9_]+)/i
);

if(m) return m[1];

return "Trigger";
}

/* ==========================================================
   ACTION
========================================================== */
function detectAction(text){

const lower =
String(text).toLowerCase();

/* FastUpdate etc */
let m = text.match(
/\b([A-Z][a-zA-Z]+)\s*([A-Z]-[A-Za-z0-9\-_]+)/);

if(m){
return m[1] + " (" + m[2] + ")";
}

if(lower.includes("start")) return "Started";
if(lower.includes("complete")) return "Completed";
if(lower.includes("update")) return "Updated";
if(lower.includes("insert")) return "Inserted";
if(lower.includes("delete")) return "Deleted";
if(lower.includes("post")) return "POST";
if(lower.includes("get")) return "GET";
if(lower.includes("fail")) return "Failed";
if(lower.includes("error")) return "Failed";

return "Executed";
}

/* ==========================================================
   ERROR
========================================================== */
function detectError(text){

const lower =
String(text).toLowerCase();

return (
lower.includes("error") ||
lower.includes("exception") ||
lower.includes("failed") ||
lower.includes("fatal") ||
lower.includes("gack")
) ? "Yes" : "No";
}

function extractError(text){

let m;

m = text.match(
/([A-Za-z0-9_.]+Exception:.*)/i
);
if(m) return trimLong(m[1]);

m = text.match(
/error[: ]+(.*)/i
);
if(m) return trimLong(m[1]);

return "Unknown Error";
}

function trimLong(t){

if(t.length > 180){
return t.substring(0,180)+"...";
}

return t;
}

/* ==========================================================
   SUMMARY
========================================================== */
function renderSummary(data){

document.getElementById("summaryCards").innerHTML = `
<div class="card"><h3>Total Valid Rows</h3><div class="num">${data.length}</div></div>
<div class="card"><h3>Flows</h3><div class="num">${count(data,"Flow")}</div></div>
<div class="card"><h3>Apex</h3><div class="num">${count(data,"Apex")}</div></div>
<div class="card"><h3>Triggers</h3><div class="num">${count(data,"Trigger")}</div></div>
<div class="card"><h3>Batch</h3><div class="num">${count(data,"Batch")}</div></div>
<div class="card"><h3>Errors</h3><div class="num">${data.filter(x=>x.error==="Yes").length}</div></div>
`;
}

function count(arr,type){
return arr.filter(x=>x.type===type).length;
}

/* ==========================================================
   TABLE
========================================================== */
function renderTable(data){

const tbody =
document.querySelector("#resultTable tbody");

if(data.length===0){
tbody.innerHTML =
`<tr><td colspan="7">No valid rows found</td></tr>`;
return;
}

let html = "";

data.sort((a,b)=>
new Date(a.time)-new Date(b.time)
);

data.slice(0,1500).forEach(r=>{

html += `
<tr>
<td>${r.time}</td>
<td>${r.type}</td>
<td>${r.name}</td>
<td>${r.id}</td>
<td>${r.action}</td>
<td class="${r.error==="Yes"?"bad":"ok"}">${r.error}</td>
<td>${r.errorDetails}</td>
</tr>
`;
});

tbody.innerHTML = html;
}

/* ==========================================================
   GROUPED
========================================================== */
function prepareGrouped(data){

groupedCache = {};

data.forEach(r=>{

const key =
r.type + " | " + r.id;

if(!groupedCache[key]){
groupedCache[key] = [];
}

groupedCache[key].push(r);
});

renderGrouped();
}

function renderGrouped(){

const div =
document.getElementById("groupedResults");

let html = "";

Object.keys(groupedCache)
.slice(0,100)
.forEach(key=>{

html += `
<div class="groupCard">
<h3>${key}</h3>
`;

groupedCache[key]
.slice(0,20)
.forEach(x=>{

html += `
<div class="event">
${x.time} → ${x.action}
<div class="small">
${x.error==="Yes"
? "❌ " + x.errorDetails
: "Success"}
</div>
</div>
`;
});

html += `</div>`;
});

div.innerHTML =
html || "No grouped data";
}

/* ==========================================================
   SEARCH
========================================================== */
function filterRows(){

const q =
document.getElementById("searchBox")
.value.toLowerCase();

const filtered =
globalResults.filter(r=>

r.time.toLowerCase().includes(q) ||
r.type.toLowerCase().includes(q) ||
r.name.toLowerCase().includes(q) ||
r.id.toLowerCase().includes(q) ||
r.action.toLowerCase().includes(q)

);

renderTable(filtered);
prepareGrouped(filtered);
}

/* ==========================================================
   LOADING
========================================================== */
function showLoading(msg){

document.getElementById("summaryCards").innerHTML =
`
<div class="card">
<h3>Status</h3>
<div class="num">${msg}</div>
</div>
`;
}

function hideLoading(){}