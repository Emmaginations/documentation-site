/* app.js
   Single-file client-side router + content store for the fake docs.
   - Hash-based routes: #/overview, #/architecture, #/systems, #/combat, #/ai, #/network, #/api
   - Search filters titles and page content
   - Copy-to-clipboard for code blocks
*/

(() => {
  const pages = {
    overview: {
      title: "Overview",
      short: "High-level project goals, naming, and dev workflow.",
      content: `
        <h1>Portuguese Man of War — Code Documentation</h1>
        <p class="kv"><span class="badge">internal</span> Project: <strong>Portuguese Man of War</strong> — Underwater FPS prototype</p>
        <p>This documentation focuses on the code architecture and engineering decisions. It is intended for gameplay programmers, systems engineers, and tools developers.</p>

        <div class="panel">
          <h3>Design goals</h3>
          <ul>
            <li>Fast, responsive first-person movement adapted for water physics.</li>
            <li>Deterministic server-side simulation for authoritative multiplayer.</li>
            <li>Modular combat system (weapons, gas/buoyancy, pressure effects).</li>
            <li>Procedural level seeding for underwater caves and wrecks.</li>
          </ul>
        </div>

        <div class="panel">
          <h3>Dev workflow (recommended)</h3>
          <ol>
            <li>Write/update docs in markdown under <code>docs/</code>.</li>
            <li>Update gameplay code in <code>src/gameplay/</code> and run unit tests.</li>
            <li>CI: GitHub Actions builds: playtest binary for each platform + run server smoke tests.</li>
            <li>Publish static docs by building site and pushing to Azure Static Web Apps.</li>
          </ol>
        </div>

        <h2>Quick links</h2>
        <ul>
          <li><a class="inline" href="#/architecture">Architecture</a></li>
          <li><a class="inline" href="#/systems">Gameplay Systems</a></li>
          <li><a class="inline" href="#/combat">Combat & Weapons</a></li>
          <li><a class="inline" href="#/ai">AI & Enemies</a></li>
          <li><a class="inline" href="#/network">Networking</a></li>
          <li><a class="inline" href="#/api">Developer API</a></li>
        </ul>
      `
    },

    architecture: {
      title: "Architecture",
      short: "Engine choices, module boundaries, data flow.",
      content: `
        <h1>Architecture</h1>
        <p>This project uses a hybrid approach: gameplay is implemented in <strong>C# (Unity)</strong> for rapid iteration while a headless authoritative server is implemented in <strong>C++</strong> (custom server) for simulation determinism. The static site contains pseudocode and examples.</p>

        <h2>Module overview</h2>
        <pre><code>// ASCII diagram (simplified)
Client (Unity)  <=== Websocket / UDP (inputs) ===>  Authoritative Server (C++ / ECS)
  |                                          |
  | - Rendering & local prediction           | - Deterministic physics step
  | - Client-side effects & sounds           | - Conflict resolution & rollback
  v                                          v
Asset bundles / Addressables                Persistent DB (match history, telemetry)
        </code></pre>

        <h2>Core subsystems</h2>
        <table class="table">
          <thead><tr><th>Subsystem</th><th>Responsibility</th><th>Location</th></tr></thead>
          <tbody>
            <tr><td>Movement</td><td>Swimming physics & local prediction</td><td>Client + Server</td></tr>
            <tr><td>Combat</td><td>Weapon fire, ammo, hit detection</td><td>Server authoritative</td></tr>
            <tr><td>AI</td><td>Behavior trees & perception</td><td>Server (authoritative)</td></tr>
            <tr><td>Networking</td><td>Input replication & snapshot interpolation</td><td>Both</td></tr>
            <tr><td>Build/Tools</td><td>Asset pipeline & map seeding</td><td>Editor tools</td></tr>
          </tbody>
        </table>

        <h2>Data flow: input -> simulation -> snapshot</h2>
        <p>Each client sends compact input packets (thrust, look, actions). Server runs fixed-step simulation (30-60 Hz), applies inputs, resolves collisions, and emits snapshots (state deltas). Clients interpolate snapshots and perform local prediction for responsiveness.</p>

        <h2>Determinism notes</h2>
        <ul>
          <li>Server uses 64-bit deterministic PRNG with fixed seeds for procedural content.</li>
          <li>All floating point simulation on server uses <code>double</code> with identical math-libraries across builds to minimize divergence.</li>
        </ul>
      `
    },

    systems: {
      title: "Gameplay Systems",
      short: "Movement, buoyancy, stamina, interaction and UI hooks.",
      content: `
        <h1>Gameplay Systems</h1>
        <h2>Movement & Buoyancy</h2>
        <p>Movement is hybrid: client uses a spring-damper for immediate feel; server runs simplified Navier-Stokes approximation tuned for gameplay:</p>

        <pre><code class="lang-cs">// Pseudocode (server)
/* At each fixed timestep: */
Vector3 computeDrag(Vector3 velocity, float dragCoef) {
  return -dragCoef * velocity * velocity.magnitude();
}

void PhysicsStep(Entity e, float dt) {
  Vector3 buoyancy = ComputeBuoyancy(e);
  Vector3 thrust = DecodeInput(e.input).thrust;
  Vector3 net = thrust + buoyancy + gravity + computeDrag(e.velocity, e.dragCoef);
  e.velocity += net * dt;
  e.position += e.velocity * dt;
}
        </code></pre>

        <h2>Oxygen & Stamina</h2>
        <p>Players manage oxygen (survivability) and stamina (moving & dodging). Systems are event-driven to allow easy tuning.</p>
        <table class="table">
          <thead><tr><th>Variable</th><th>Default</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>oxygenMax</td><td>120 (seconds)</td><td>Reduced when toxic zones encountered</td></tr>
            <tr><td>staminaMax</td><td>100</td><td>Recharges when not dodging</td></tr>
            <tr><td>swimSpeed</td><td>4.5 m/s</td><td>Modulated by drag & exhaustion</td></tr>
          </tbody>
        </table>

        <h2>Interaction & Cover</h2>
        <p>Underwater cover uses volumetric occluders to reduce visibility; interaction points are stored as <code>Interactable</code> components with RPCs for client requests.</p>
      `
    },

    combat: {
      title: "Combat & Weapons",
      short: "Weapons, hit detection, damage model, and FX.",
      content: `
        <h1>Combat & Weapons</h1>
        <p>Combat is tuned to feel weighty and fluid. Weapons are components; hits are resolved on server. Below is the typical weapon component API.</p>

        <div class="code-head"><strong>WeaponComponent (C# pseudocode)</strong>
            <button class="copy-btn" data-copy>Copy</button>
        </div>
        <pre><code class="lang-cs">// WeaponComponent (client & server contract)
public class WeaponComponent {
  public string id;
  public float baseDamage;
  public float range; // effective underwater range (meters)
  public float fireRate; // bullets per second
  public float projectileSpeed;
  public float spread; // cone angle
  public bool isHitscan;
  public void Fire(Vector3 origin, Vector3 dir, Player owner);
}
        </code></pre>

        <h2>Underwater Effects</h2>
        <ul>
          <li><strong>Projectile drag:</strong> projectiles slow quickly; pellet weapons use short-range burst patterns.</li>
          <li><strong>Bubble tracers:</strong> make aiming readable — implemented as lightweight particle systems spawned on client prediction.</li>
        </ul>

        <h2>Damage model</h2>
        <p>Damage is split into categories: <code>kinetic</code>, <code>chemical</code>, and <code>bio</code>. Some enemies have resistances. Example:</p>
        <pre><code class="lang-cs">// Damage resolution (server)
Damage ApplyDamage(Entity target, Damage d) {
  float effective = d.amount;
  effective *= (1.0f - target.resistances[d.type]); // resistances in [0,1]
  target.health -= effective;
  if (target.health <= 0) { target.Die(); }
  return new Damage(effective, d.type);
}
        </code></pre>

        <h2>Hit detection</h2>
        <p>Server authoritative: For hitscan, the server raycasts in fixed-step physics. For projectiles, server spawns authoritative projectiles and resolves collisions on the server.</p>

        <h2>Tuning tips</h2>
        <ol>
          <li>Keep projectile lifetimes short underwater — default 1.2s for high drag weapons.</li>
          <li>Use separate audio mixer groups for underwater ambience and weapon FX to better duck music during gunplay.</li>
        </ol>
      `
    },

    ai: {
      title: "AI & Enemies",
      short: "Enemy types, behavior trees, perception and pathfinding underwater.",
      content: `
        <h1>AI & Enemies</h1>
        <p>The primary enemy is the radioactive, zombie-like <strong>Portuguese Man O' War hydrozoan</strong>. AI runs server-side; clients display predicted animations.</p>

        <h2>Enemy taxonomy</h2>
        <ul>
          <li><strong>Scout</strong> — fast, low HP, flanking behavior.</li>
          <li><strong>Brute</strong> — slow, high HP, uses lunge attacks.</li>
          <li><strong>Spitter</strong> — ranged chemical attacks that create toxic zones.</li>
          <li><strong>Colonies</strong> — procedural clusters that generate smaller spawns.</li>
        </ul>

        <h2>Behavior model</h2>
        <p>We use behavior trees with a blackboard. Perception is modeled via three sensors: sonar-like ping, line-of-sight, and chemical gradient sensing (for blood/toxin plumes).</p>

        <div class="panel">
          <h3>Example behavior (simplified): Scout</h3>
          <pre><code class="lang-cs">// Scout BT pseudocode
Selector
  Sequence (Evade & flank)
    If(SeesPlayer) -> MoveTo(FlankPosition)
  Sequence (Hunt)
    If(HeardNoise) -> MoveTo(LastNoisePosition)
  Sequence (Wander)
    MoveTo(RandomUnderwaterWaypoint)
          </code></pre>
        </div>

        <h2>Pathfinding</h2>
        <p>We use a 3D navmesh voxelization with flow fields for swarms. The navmesh generator runs as an editor tool and exports compact flow fields consumed by the server.</p>
      `
    },

    network: {
      title: "Networking",
      short: "Packet formats, interpolation, servers, and match flow.",
      content: `
        <h1>Networking</h1>
        <h2>Transport</h2>
        <p>We use a hybrid: reliable TCP-like channel for match setup + UDP for inputs and snapshots. During connection, we handshake using a short-lived TCP control channel, then migrate to UDP for performance.</p>

        <h2>Packet formats</h2>
        <pre><code class="lang-js">// Input packet (compact)
{
  t: 3456789,    // client tick
  p: [0.12, -0.03, 1.0], // pitch,yaw,roll compressed
  m: 0b0101,     // bitmask: forward,back,left,right
  a: 0b0010      // actions (fire, dash, interact)
}
        </code></pre>

        <h2>Snapshot deltas</h2>
        <p>Snapshots use entity-component deltas. Snapshot compression includes entity packing and quantization of transforms.</p>

        <h2>Authoritative server flow</h2>
        <ol>
          <li>Accept inputs, validate auth & anti-cheat tokens</li>
          <li>Apply player inputs to simulation</li>
          <li>Resolve physics, collisions, and AI</li>
          <li>Emit snapshots to clients (only visible entities)</li>
        </ol>

        <h2>Reconciliation & prediction</h2>
        <p>Clients perform local prediction and reconcile using authoritative snapshots while smoothly interpolating corrections using a hermite curve to hide snap corrections.</p>

        <h2>Example: simple snapshot loop (C++ pseudocode)</h2>
        <pre><code class="lang-cpp">// Server main loop
while (running) {
  collectInputs();
  simulateFixedSteps();
  packSnapshots();
  sendSnapshotsToClients();
  sleepUntilNextFrame();
}
        </code></pre>
      `
    },

    api: {
      title: "Developer API",
      short: "Editor tooling endpoints, telemetry, and sample RPCs.",
      content: `
        <h1>Developer API</h1>
        <p>Below are the primary endpoints and example usage for internal tooling and telemetry ingestion.</p>

        <h2>Auth / Setup</h2>
        <pre><code class="lang-js">POST /api/auth/login
Body: { apiKey: "xxxx" }
Returns: { token: "jwt-token", expires: "..."}
        </code></pre>

        <h2>Telemetry</h2>
        <p>Telemetry is posted from clients to an ingestion endpoint (low bandwidth, aggregated events).</p>
        <pre><code class="lang-js">POST /api/telemetry/event
Body: {
  game: "PMOW",
  event: "match_end",
  payload: { matchId:"abc123", duration: 420, winners: [...] }
}
        </code></pre>

        <h2>Editor Tools RPC</h2>
        <p>The editor exposes a websocket API for tools integration (seed generation, navmesh bake).</p>
        <pre><code class="lang-js">// WebSocket messages
{
  type: "bake_navmesh",
  payload: { levelId: "wreck_01", voxelSize: 0.5 }
}
        </code></pre>

        <h2>Sample client helper</h2>
        <pre><code class="lang-js">// simple HTTP utility (browser)
async function postJson(url, data, token){
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type":"application/json", "Authorization": "Bearer " + token },
    body: JSON.stringify(data)
  });
  return res.json();
}
        </code></pre>

        <h2>Integration notes</h2>
        <ul>
          <li>All API endpoints require team JWT tokens and have rate limits.</li>
          <li>Telemetry payloads should be small; prefer counters & aggregates.</li>
          <li>Editor tools authenticate with ephemeral tokens generated by CI for security.</li>
        </ul>
      `
    }
  };

  // Build TOC
  const tocEl = document.getElementById('toc');
  function buildTOC(){
    tocEl.innerHTML = '';
    for (const key of Object.keys(pages)){
      const li = document.createElement('li');
      li.innerHTML = `<a href="#/${key}" data-link>${pages[key].title}</a>`;
      tocEl.appendChild(li);
    }
  }

  // render page by key
  const pageEl = document.getElementById('page');
  function renderPage(key){
    if(!pages[key]) key = 'overview';
    document.title = pages[key].title + " — PMOW Docs";
    pageEl.innerHTML = pages[key].content;
    // wire copy buttons
    document.querySelectorAll('.copy-btn').forEach(btn=>{
      btn.onclick = (e)=>{
        // find next code block
        const pre = btn.parentElement.nextElementSibling;
        if(pre && pre.tagName === 'PRE'){
          const code = pre.innerText;
          navigator.clipboard?.writeText(code).then(()=>{
            btn.textContent = 'Copied';
            setTimeout(()=>btn.textContent='Copy',900);
          });
        }
      };
    });
  }

  // router
  function route(){
    const hash = location.hash || '#/overview';
    const key = hash.replace('#/','').split('/')[0] || 'overview';
    renderPage(key);
    highlightActiveLink(key);
  }

  function highlightActiveLink(key){
    document.querySelectorAll('.topnav a').forEach(a=>{
      a.classList.toggle('active', a.getAttribute('href') === '#/'+key);
    });
    // highlight toc
    document.querySelectorAll('#toc a').forEach(a=>{
      a.classList.toggle('active', a.getAttribute('href') === '#/'+key);
    });
  }

  // search
  const searchInput = document.getElementById('search');
  searchInput.addEventListener('input', onSearch);
  function onSearch(){
    const q = searchInput.value.trim().toLowerCase();
    if(q.length === 0){
      buildTOC();
      return;
    }
    // filter pages by title and short content
    tocEl.innerHTML = '';
    for (const [key, p] of Object.entries(pages)){
      if(p.title.toLowerCase().includes(q) || p.short.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)){
        const li = document.createElement('li');
        li.innerHTML = `<a href="#/${key}" data-link>${p.title} <small style="color:var(--muted)">— ${p.short}</small></a>`;
        tocEl.appendChild(li);
      }
    }
  }

  // sample download button
  document.getElementById('download-sample').addEventListener('click', async ()=>{
    const sample = {
      branch: "main",
      version: "0.9.2-alpha",
      builds: [
        {platform:"win64", url:"/artifacts/pmow_win64_0.9.2.zip", sha256:"..."},
        {platform:"linux", url:"/artifacts/pmow_server_0.9.2.tar.gz", sha256:"..."}
      ]
    };
    const blob = new Blob([JSON.stringify(sample, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pmow.buildinfo.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  // initialize
  buildTOC();
  window.addEventListener('hashchange', route);
  route();

  // click delegation for header nav (to update active)
  document.querySelectorAll('[data-link]').forEach(a=>{
    a.addEventListener('click', ()=>setTimeout(route,50));
  });

  // keyboard shortcut: "/" to focus search
  window.addEventListener('keydown', (e)=>{
    if(e.key === '/' && document.activeElement !== searchInput){
      e.preventDefault();
      searchInput.focus();
    }
  });

})();
