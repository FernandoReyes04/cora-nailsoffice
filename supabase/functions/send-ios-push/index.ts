import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function base64UrlEncode(data: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < data.length; i++) binary += String.fromCharCode(data[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function createApnsJwt(
  p8Pem: string,
  keyId: string,
  teamId: string
): Promise<string> {
  const header = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ alg: "ES256", kid: keyId }))
  );
  const claims = base64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) })
    )
  );
  const signingInput = `${header}.${claims}`;

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(p8Pem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { title, body, data } = await req.json();

    const apnsKeyP8 = Deno.env.get("APNS_KEY_P8");
    const apnsKeyId = Deno.env.get("APNS_KEY_ID");
    const apnsTeamId = Deno.env.get("APNS_TEAM_ID");
    const apnsBundleId = Deno.env.get("APNS_BUNDLE_ID") ?? "com.cora.nailsoffice";
    const apnsSandbox = Deno.env.get("APNS_SANDBOX") === "true";

    if (!apnsKeyP8 || !apnsKeyId || !apnsTeamId) {
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason:
            "APNs secrets (APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID) not configured yet.",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: tokens, error } = await supabase
      .from("device_tokens")
      .select("token")
      .eq("platform", "ios")
      .eq("is_active", true);

    if (error) throw error;
    if (!tokens || tokens.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, sent: 0, reason: "No registered iOS devices." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const jwt = await createApnsJwt(apnsKeyP8, apnsKeyId, apnsTeamId);
    const apnsHost = apnsSandbox
      ? "https://api.sandbox.push.apple.com"
      : "https://api.push.apple.com";

    const payload = JSON.stringify({
      aps: {
        alert: {
          title: title ?? "CORA — Nailsoffice",
          body: body ?? "Nueva actualización en tu agenda",
        },
        sound: "default",
      },
      ...(data ?? {}),
    });

    const results = await Promise.all(
      tokens.map(async ({ token }) => {
        const res = await fetch(`${apnsHost}/3/device/${token}`, {
          method: "POST",
          headers: {
            authorization: `bearer ${jwt}`,
            "apns-topic": apnsBundleId,
            "apns-push-type": "alert",
            "apns-priority": "10",
            "content-type": "application/json",
          },
          body: payload,
        });
        return { token: token.slice(0, 8), status: res.status, ok: res.ok };
      })
    );

    return new Response(
      JSON.stringify({ ok: true, sent: results.filter((r) => r.ok).length, results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown push error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
