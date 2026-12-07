import JSZip from 'jszip';
import type { AppConfigRecord, PanelRecord, ResourceRecord } from './types.ts';

export interface SketchwareIntegrationBundle {
  endpointUrl: string;
  requestMethod: 'POST';
  headers: Record<string, string>;
  requestPayloadExample: string;
  requestNetworkGuide: string[];
  javaSnippet: string;
  blockByBlockGuide: Array<{
    step: string;
    componentOrEvent: string;
    detail: string;
  }>;
  installIdGuide: string;
  sampleDemoResponse: string;
  webViewGuide: string;
}

export function buildSketchwareIntegration(
  app: AppConfigRecord,
  panel: PanelRecord,
  baseUrl: string,
  sampleResource?: ResourceRecord | null
): SketchwareIntegrationBundle {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const endpointUrl = `${cleanBase}/api/license/check`;

  const requestPayloadObj = {
    user_key: 'JMX-XXXX-XXXX-XXXX',
    serial: '<APP_INSTALL_UUID>',
    product: app.product,
    app_id: app.id,
  };
  const requestPayloadExample = JSON.stringify(requestPayloadObj, null, 2);

  const requestNetworkGuide = [
    `1. Open Sketchware / Sketchware Pro -> View -> Component tab -> click '+' and add RequestNetwork named 'licenseReq'.`,
    `2. Add SharedPreferences named 'jm_prefs' (File Name: 'jerry_modx_prefs') to store the persistent installation UUID.`,
    `3. In onCreate, generate or read the installation UUID (do NOT use IMEI, phone number, or Contacts).`,
    `4. When the user taps Activate / Login, build a HashMap<String, Object> body with keys: 'user_key', 'serial', 'product' ("${app.product}"), and 'app_id' ("${app.id}").`,
    `5. Set headers with 'Content-Type': 'application/json', attach params via RequestNetworkController.REQUEST_BODY, and call licenseReq.startRequestNetwork(RequestNetworkController.POST, "${endpointUrl}", "check_license", _licenseReq_request_listener).`,
  ];

  const javaSnippet = `// Jerry ModX Sketchware Pro Integration — ${app.app_name} (${app.package_name})
// Compatible with Android / Sketchware Pro. Contains NO server secrets.

// 1) Persistent App-Private Installation ID (call inside onCreate or helper)
private String getOrCreateInstallId() {
    android.content.SharedPreferences prefs = getSharedPreferences("jerry_modx_prefs", MODE_PRIVATE);
    String installId = prefs.getString("jm_install_id", "");
    if (installId == null || installId.trim().isEmpty()) {
        installId = java.util.UUID.randomUUID().toString();
        prefs.edit().putString("jm_install_id", installId).apply();
    }
    return installId;
}

// 2) Send HTTPS License Check (call inside buttonActivate.onClick)
private void verifyJerryModXLicense(String rawKey) {
    final String userKey = rawKey == null ? "" : rawKey.trim().toUpperCase();
    if (userKey.isEmpty()) {
        textStatus.setText("Please enter your license key.");
        return;
    }

    final String installId = getOrCreateInstallId();
    final String endpointUrl = "${endpointUrl}";

    buttonActivate.setEnabled(false);
    textStatus.setText("Verifying license...");

    new Thread(new Runnable() {
        @Override
        public void run() {
            java.net.HttpURLConnection conn = null;
            try {
                java.net.URL url = new java.net.URL(endpointUrl);
                conn = (java.net.HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(12000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                conn.setRequestProperty("Accept", "application/json");

                org.json.JSONObject payload = new org.json.JSONObject();
                payload.put("user_key", userKey);
                payload.put("serial", installId);
                payload.put("product", "${app.product}");
                payload.put("app_id", "${app.id}");

                byte[] outBytes = payload.toString().getBytes("UTF-8");
                java.io.OutputStream os = conn.getOutputStream();
                os.write(outBytes);
                os.flush();
                os.close();

                int code = conn.getResponseCode();
                java.io.InputStream is = (code >= 200 && code < 400)
                        ? conn.getInputStream()
                        : conn.getErrorStream();
                java.io.BufferedReader br = new java.io.BufferedReader(new java.io.InputStreamReader(is, "UTF-8"));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
                br.close();

                final String rawResponse = sb.toString();
                final org.json.JSONObject json = new org.json.JSONObject(rawResponse);
                final boolean status = json.optBoolean("status", false);
                final boolean valid = json.optBoolean("valid", false);
                final String reason = json.optString("reason", "unknown");
                final String message = json.optString("message", "License verification failed.");
                final org.json.JSONObject data = json.optJSONObject("data");
                final String expiry = data != null ? data.optString("EXP", "") : "";

                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        buttonActivate.setEnabled(true);
                        if (status && valid) {
                            textStatus.setText("Active (" + expiry + ")");
                            // TODO: Proceed to unlocked MainActivity
                        } else if ("paused".equals(reason)) {
                            textStatus.setText("Key paused: " + message);
                        } else if ("expired".equals(reason)) {
                            textStatus.setText("Key expired: " + message);
                        } else if ("device_limit".equals(reason)) {
                            textStatus.setText("Device limit reached. Reset HWID in portal.");
                        } else if ("invalid_key".equals(reason) || "product_mismatch".equals(reason)) {
                            textStatus.setText("Invalid license: " + message);
                        } else {
                            textStatus.setText(message);
                        }
                    }
                });
            } catch (java.net.SocketTimeoutException te) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        buttonActivate.setEnabled(true);
                        textStatus.setText("Request timed out. Check connection and retry.");
                    }
                });
            } catch (java.io.IOException ioe) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        buttonActivate.setEnabled(true);
                        textStatus.setText("No internet connection or network unreachable.");
                    }
                });
            } catch (org.json.JSONException je) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        buttonActivate.setEnabled(true);
                        textStatus.setText("Malformed server response.");
                    }
                });
            } catch (Exception e) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        buttonActivate.setEnabled(true);
                        textStatus.setText("Verification error. Please retry.");
                    }
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
    }).start();
}`;

  const blockByBlockGuide = [
    {
      step: '1. UI Widgets (main.xml)',
      componentOrEvent: 'EditText (editKey), Button (buttonActivate), TextView (textStatus)',
      detail: 'Place an EditText for the license key, a Button to trigger verification, and a TextView to display status/expiry.',
    },
    {
      step: '2. Component Setup',
      componentOrEvent: 'SharedPreferences (jm_prefs) + RequestNetwork (licenseReq)',
      detail: 'Add SharedPreferences with file name "jerry_modx_prefs" to persist the installation UUID across launches.',
    },
    {
      step: '3. Helper Method Block',
      componentOrEvent: 'MoreBlock / Custom Java Block',
      detail: 'Paste getOrCreateInstallId() and verifyJerryModXLicense(String rawKey) into a Sketchware Pro Custom Code / MoreBlock.',
    },
    {
      step: '4. Button OnClick Event',
      componentOrEvent: 'buttonActivate -> onClick',
      detail: 'Add an "add source directly" block calling: verifyJerryModXLicense(editKey.getText().toString());',
    },
    {
      step: '5. AndroidManifest Permissions',
      componentOrEvent: 'INTERNET permission only',
      detail: 'Ensure android.permission.INTERNET is enabled. Do NOT request READ_PHONE_STATE or IMEI permissions.',
    },
  ];

  const installIdGuide = [
    `Installation ID Strategy (Privacy-Safe):`,
    `- On first launch, generate UUID.randomUUID().toString() and store it in app-private SharedPreferences ("jerry_modx_prefs", key "jm_install_id").`,
    `- Reuse that exact stored UUID for every license check so the device stays bound consistently.`,
    `- Do NOT collect IMEI, Android Serial, MAC address, phone number, or contacts.`,
    `- If the user uninstalls the app or clears app data, the installation ID resets — users can clear their bound slot via /reset (up to 2 resets/day) or ask an admin to reset HWID in Device Manager.`,
  ].join('\n');

  const sampleDemoResponse = JSON.stringify(
    {
      _demo_notice: 'DOCUMENTATION SAMPLE ONLY — Use the Live API Tester for real verification',
      status: true,
      valid: true,
      reason: 'ok',
      message: 'License verified successfully',
      data: {
        EXP: '2027-01-07 12:00:00 UTC',
        credit: 'jerry_owner',
        product: app.product,
        panel: panel.slug,
        token: '<HMAC_SHA256_SIGNED_TOKEN_IF_ENABLED>',
      },
    },
    null,
    2
  );

  const resourceUrl = sampleResource
    ? `${cleanBase}/api/resources/serve/${encodeURIComponent(panel.slug)}/${encodeURIComponent(sampleResource.slug)}`
    : `${cleanBase}/api/resources/serve/${encodeURIComponent(panel.slug)}/<RESOURCE_SLUG>`;

  const webViewGuide = `// Safe Android WebView Resource Loader (JavaScript OFF by default)
WebView webView = findViewById(R.id.webview_resource);
android.webkit.WebSettings settings = webView.getSettings();
settings.setJavaScriptEnabled(${sampleResource?.allow_js ? 'true /* Explicitly opted-in for this resource */' : 'false'});
settings.setAllowFileAccess(false);
settings.setAllowContentAccess(false);
if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
    settings.setSafeBrowsingEnabled(true);
}
webView.setWebViewClient(new android.webkit.WebViewClient() {
    @Override
    public boolean shouldOverrideUrlLoading(android.webkit.WebView view, android.webkit.WebResourceRequest request) {
        String host = request.getUrl().getHost();
        String allowedHost = android.net.Uri.parse("${cleanBase}").getHost();
        if (host != null && host.equalsIgnoreCase(allowedHost) && "https".equalsIgnoreCase(request.getUrl().getScheme())) {
            return false; // Allow panel resource navigation
        }
        // Block untrusted external navigation (or open allowlisted URLs externally)
        return true;
    }
});
webView.loadUrl("${resourceUrl}");`;

  return {
    endpointUrl,
    requestMethod: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    requestPayloadExample,
    requestNetworkGuide,
    javaSnippet,
    blockByBlockGuide,
    installIdGuide,
    sampleDemoResponse,
    webViewGuide,
  };
}

export async function generateIntegrationZipBuffer(
  app: AppConfigRecord,
  panel: PanelRecord,
  baseUrl: string,
  sampleResource?: ResourceRecord | null
): Promise<Buffer> {
  const bundle = buildSketchwareIntegration(app, panel, baseUrl, sampleResource);
  const zip = new JSZip();

  zip.file(
    'README.md',
    `# ${app.app_name} — Jerry ModX Sketchware Integration\n\n` +
      `- Panel: ${panel.name} (${panel.slug})\n` +
      `- Package Name: ${app.package_name}\n` +
      `- Product: ${app.product}\n` +
      `- App ID: ${app.id}\n` +
      `- Endpoint: ${bundle.endpointUrl}\n\n` +
      `## RequestNetwork Setup\n\n${bundle.requestNetworkGuide.join('\n')}\n\n` +
      `## Installation ID Policy\n\n${bundle.installIdGuide}\n\n` +
      `## Block-by-Block Guide\n\n` +
      bundle.blockByBlockGuide
        .map((b) => `### ${b.step}\n- Target: ${b.componentOrEvent}\n- Instructions: ${b.detail}`)
        .join('\n\n') +
      '\n'
  );

  zip.file('JerryModXLicenseHelper.java', bundle.javaSnippet);
  zip.file('request_example.json', bundle.requestPayloadExample);
  zip.file('sample_demo_response.json', bundle.sampleDemoResponse);
  zip.file('WebViewSafeLoader.java', bundle.webViewGuide);

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
