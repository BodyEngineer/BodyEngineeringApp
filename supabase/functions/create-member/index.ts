import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  let supabase: ReturnType<typeof createClient> | null = null;
  let createdAuthUserId: string | null = null;

  try {
    supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const body = await req.json();

    const {
      type,
      owner_id,
      full_name,
      email,
      password,
      phone,
      membership_type,
      membership_start,
      membership_end,
      batch_timing,
      notes,
      goal,
      package_type,

      // Online client fields
      service_type,
      start_date,
      expiry_date,
      enable_diet_plan,
      enable_assessments,
    } = body;

    // Validate basic information
    if (!owner_id || !full_name || !email || !password) {
      throw new Error("Please provide all required client details.");
    }

    if (type !== "online" && type !== "gym") {
      throw new Error("Invalid member type.");
    }

    // Validate online service type
    if (
      type === "online" &&
      service_type &&
      !["video_coaching", "workout_plan_only"].includes(service_type)
    ) {
      throw new Error("Invalid online coaching service type.");
    }

    // Validate membership dates
    if (
      type === "online" &&
      start_date &&
      expiry_date &&
      expiry_date < start_date
    ) {
      throw new Error("Expiry date cannot be earlier than start date.");
    }

    // Create Auth user
    const { data: authData, error: authError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authError) throw authError;

    createdAuthUserId = authData.user.id;

    // Create Online Client
    if (type === "online") {
      const { error } = await supabase
        .from("online_clients")
        .insert({
          owner_id,
          auth_user_id: authData.user.id,

          full_name,
          email,
          phone,
          goal,
          package_type,

          // Coaching service
          service_type: service_type || "workout_plan_only",

          // Membership dates
          start_date: start_date || null,
          expiry_date: expiry_date || null,

          // Optional features
          enable_diet_plan: enable_diet_plan ?? true,
          enable_assessments: enable_assessments ?? true,
        });

      if (error) throw error;

    } else {
      // Existing Gym Member Creation
      const { error } = await supabase
        .from("members")
        .insert({
          owner_id,
          auth_user_id: authData.user.id,
          full_name,
          email,
          phone,
          membership_type,
          membership_start,
          membership_end,
          batch_timing,
          notes,
        });

      if (error) throw error;
    }

    return new Response(
      JSON.stringify({
        success: true,
        user_id: authData.user.id,
      }),
      {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );

  } catch (err) {
    console.error("Create member error:", err);

    // Clean up Auth account if database insertion fails
    if (supabase && createdAuthUserId) {
      const { error: deleteError } =
        await supabase.auth.admin.deleteUser(createdAuthUserId);

      if (deleteError) {
        console.error(
          "Auth user cleanup error:",
          deleteError
        );
      }
    }

    return new Response(
      JSON.stringify({
        error: err instanceof Error
          ? err.message
          : "Unable to create member.",
      }),
      {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});