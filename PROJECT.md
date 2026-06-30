# Advanced Doctor Browser Orchestrator

The **Advanced Doctor Browser Orchestrator** is a premium PyQt6 desktop control panel and automation engine designed to coordinate anti-detect browser profiles (AdsPower and Kameleo) via Playwright. 

It handles proxy rotation (including GonzoProxy API integration), custom/weighted User-Agent spoofing, and realistic human browsing simulations (Bezier mouse curves, smooth scroll, and engagement delays).

---

## 🚀 Key Features

* **Anti-Detect Engine Support**: Direct integration with **AdsPower** (V2/V1 APIs) and **Kameleo** local APIs.
* **Smart Proxy Rotation**: Uses a local proxy pool rotation strategy. Supports manual list imports and automated generation via the **GonzoProxy API** with country, rotation, and TTL overrides.
* **Human-like Interaction**:
  * **Bezier Curves**: Simulates natural, curved mouse trajectories instead of immediate pointer jumps.
  * **Smooth Scroll**: Simulates dynamic viewport scroll durations.
  * **Natural Engagement**: Mimics page reading by hovering over headings, text, and images for randomized durations.
* **Resilient Link Finder**: Selects visible anchors with actual rendering dimensions (ignores unrendered/noscript/SEO tags). Includes automatic bypass handlers for Facebook's redirect warning page (`l.facebook.com/l.php`).
* **Direct Desktop Facebook Support**: Navigates directly to standard desktop Facebook posts, ensuring full visual rendering and avoiding mobile subdomain login wall redirects.
* **Stable Tab Management**: Defers closing auxiliary tabs until the final target page is fully loaded and verified, preventing broken redirection sessions.

---

## 📂 Project Structure

* [main.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/main.py): Entry point for the PyQt6 GUI dashboard. Manages background worker threads (`QThread`) for API connectivity, proxy testing, and running campaigns.
* [automation_runner.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/automation_runner.py): Core Playwright engine. Houses mouse/scroll simulation helpers, target link selection rules, and the campaign runner logic.
* [api_clients.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/api_clients.py): API client interfaces for communicating with AdsPower, Kameleo, and GonzoProxy endpoints.
* [proxy_manager.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/proxy_manager.py): Validates, parses, and cycles proxy credentials (supports multiple formats like `IP:Port`, `IP:Port:User:Pass`, and `User:Pass@IP:Port`).
* [config_manager.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/config_manager.py): Manages local persistent state configuration loaded from `config.json`.
* [ui_components.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/ui_components.py): Stylesheets and reusable custom PyQt6 UI elements (cards, metric indicators, rows).
* [test_backend.py](file:///c:/Users/muham/OneDrive/Desktop/Advance%20Doctor/test_backend.py): Automated test suite for validating configuration, proxy parsers, Bezier calculations, and link validation functions.

---

## 🛠️ Installation & Setup

1. **Clone or locate the workspace directory**:
   ```bash
   cd "c:/Users/muham/OneDrive/Desktop/Advance Doctor"
   ```

2. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Install Playwright drivers**:
   ```bash
   playwright install chromium
   ```

---

## 🏃 Usage Instructions

### Run the Control Panel GUI
Start the PyQt6 application dashboard:
```bash
python main.py
```

### Run Automated Unit Tests
Verify proxy parsing, configuration serialization, and target link filter logic:
```bash
python -m unittest test_backend.py
```

---

## 🧠 Core Automation Flow Logic

```mermaid
graph TD
    A[Launch Browser Profile] --> B[Navigate to Landing Page]
    B --> C[Find & Click Target Link]
    C --> D{Opens in new tab?}
    D -- Yes --> E[Switch focus to new tab]
    D -- No --> F[Stay in active page]
    E --> G[Bypass Facebook Redirect Warning]
    F --> G
    G --> H[Wait for load & Validate Content]
    H --> I[Close other tabs]
    I --> J[Simulate Page 1 Human Engagement: 30-40s]
    J --> K[Click random content link]
    K --> L[Wait for load & Validate Page 2 Content]
    L --> M[Simulate Page 2 Human Engagement: 40-55s]
    M --> N[Close browser & Delete Profile]
```

### Content Validation Retry Rule
For both Page 1 and Page 2, the content validation logic verifies standard body content (visible links, nav, section tags, text blocks). If content is missing or displays connection errors:
1. Reload/Refresh the page (wait up to 30s).
2. Check content again.
3. Repeat up to **3 refresh attempts max**.
4. If still empty/error, terminate session as failed, close the browser, and delete the profile.
