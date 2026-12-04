import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function OnlineDashboard() {
  const navigate = useNavigate();

  const [uploadingProfilePhoto, setUploadingProfilePhoto] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState(false);
  const [client, setClient] = useState(null);
  const [settings, setSettings] = useState(null);
  const [paymentRequest, setPaymentRequest] = useState(null);
  const [showRenewal, setShowRenewal] = useState(false);
  const [sessions, setSessions] = useState([]);
const [sessionsLoading, setSessionsLoading] = useState(false);

  const [paymentFile, setPaymentFile] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [renewalPeriod, setRenewalPeriod] = useState("monthly");

  const [qrImageUrl, setQrImageUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadSessionHistory(clientId) {
    try {
      setSessionsLoading(true);
  
      const { data, error } = await supabase
        .from("online_client_sessions")
        .select("id, session_date, session_type, remarks, created_at")
        .eq("online_client_id", clientId)
        .order("session_date", { ascending: false })
        .order("created_at", { ascending: false });
  
      if (error) throw error;
  
      setSessions(data || []);
    } catch (err) {
      console.error("Client session history error:", err);
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      if (!user) {
        navigate("/member-login");
        return;
      }

      const { data: clientData, error: clientError } =
        await supabase
          .from("online_clients")
          .select("*")
          .eq("auth_user_id", user.id)
          .single();

      if (clientError) throw clientError;

      setClient(clientData);

      if (clientData.service_type === "video_coaching") {
        await loadSessionHistory(clientData.id);
      } else {
        setSessions([]);
      }

      const { data: settingsData, error: settingsError } =
        await supabase
          .from("website_settings")
          .select("*")
          .eq("id", 1)
          .maybeSingle();

      if (settingsError) throw settingsError;

      setSettings(settingsData);

      const { data: requestData, error: requestError } =
        await supabase
          .from("payment_requests")
          .select("*")
          .eq("online_client_id", clientData.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

      if (requestError) throw requestError;

      setPaymentRequest(requestData || null);

      const { data: qrData, error: qrError } =
        await supabase.storage
          .from("payment-media")
          .createSignedUrl("gpay-qr.jpeg", 3600);

      if (qrError) {
        console.error("Payment QR error:", qrError);
      } else {
        setQrImageUrl(qrData?.signedUrl || "");
      }

      if (requestData?.status === "pending") {
        setRenewalPeriod(
          requestData.renewal_period || "monthly"
        );
      }
    } catch (err) {
      console.error("Online dashboard error:", err);
      setError(err.message || "Unable to load your dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function handleProfilePhotoUpload(event) {
    const file = event.target.files?.[0];

    if (!file || !client?.id) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      alert("Please select a JPG, PNG or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Please select an image smaller than 5 MB.");
      event.target.value = "";
      return;
    }

    let uploadedFilePath = null;

    try {
      setUploadingProfilePhoto(true);

      const extension = file.name.split(".").pop().toLowerCase();

      const filePath =
        `online-clients/${client.id}/${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(filePath, file, {
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      uploadedFilePath = filePath;

      const { data: publicUrlData } = supabase.storage
        .from("profile-photos")
        .getPublicUrl(filePath);

      const photoUrl = publicUrlData.publicUrl;

      const { data: updatedClient, error: updateError } = await supabase
      .from("online_clients")
      .update({
        profile_photo: photoUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", client.id)
      .eq("auth_user_id", client.auth_user_id)
      .select("id, profile_photo")
      .single();
    
    if (updateError) throw updateError;
    
    if (!updatedClient?.profile_photo) {
      throw new Error("Profile photo URL was not saved.");
    }
    
    setClient((previous) => ({
      ...previous,
      profile_photo: updatedClient.profile_photo,
    }));

    setProfilePhotoError(false);

      alert("Profile picture updated successfully! ✅");
    } catch (error) {
      console.error("Profile photo upload error:", error);

      if (uploadedFilePath) {
        const { error: cleanupError } = await supabase.storage
          .from("profile-photos")
          .remove([uploadedFilePath]);

        if (cleanupError) {
          console.error("Profile photo cleanup error:", cleanupError);
        }
      }

      alert(error.message || "Unable to update profile picture.");
    } finally {
      setUploadingProfilePhoto(false);
      event.target.value = "";
    }
  }

  async function handlePaymentSubmit() {
    if (!client?.id) {
      setMessage("Client information is unavailable.");
      return;
    }

    if (!paymentFile) {
      setMessage("Please select your payment screenshot.");
      return;
    }

    if (!paymentAmount || Number(paymentAmount) <= 0) {
      setMessage("Please enter a valid payment amount.");
      return;
    }

    if (paymentRequest?.status === "pending") {
      setMessage("Your payment is already awaiting verification.");
      return;
    }

    try {
      setSubmitting(true);
      setMessage("");
      setError("");

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error("Please log in again.");

      const extension =
        paymentFile.name.split(".").pop()?.toLowerCase() || "jpg";

      const filePath =
        `${client.id}/${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("payment-media")
        .upload(filePath, paymentFile, {
          contentType: paymentFile.type,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const paymentData = {
        online_client_id: client.id,
        amount: Number(paymentAmount),
        screenshot_url: filePath,
        status: "pending",
        payment_method: "online",
        payment_date: new Date().toISOString().split("T")[0],
        renewal_period: renewalPeriod,
      };

      const { data: requestData, error: requestError } =
        await supabase
          .from("payment_requests")
          .insert(paymentData)
          .select()
          .single();

      if (requestError) {
        const { error: cleanupError } = await supabase.storage
          .from("payment-media")
          .remove([filePath]);

        if (cleanupError) {
          console.error("Screenshot cleanup error:", cleanupError);
        }

        throw requestError;
      }

      setPaymentRequest(requestData);
      setPaymentFile(null);
      setPaymentAmount("");

      setMessage(
        "Payment submitted successfully! Waiting for owner approval."
      );
    } catch (err) {
      console.error("Online payment submission error:", err);

      setMessage(
        err.message || "Payment submission failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    const { error: logoutError } = await supabase.auth.signOut();

    if (logoutError) {
      setError(logoutError.message);
      return;
    }

    navigate("/member-login");
  }

  if (loading) {
    return (
      <div className="page-loading">
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="page online-dashboard-page">
        <div className="alert alert-error">
          {error || "Online client profile could not be found."}
        </div>

        <button className="view-btn" onClick={handleLogout}>
          Sign Out
        </button>
      </div>
    );
  }

  const today = new Date();

  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const expiry = client.expiry_date
    ? new Date(`${client.expiry_date}T00:00:00`)
    : null;

  const daysRemaining = expiry
    ? Math.ceil((expiry - todayStart) / (1000 * 60 * 60 * 24))
    : null;

  const isExpired =
    daysRemaining === null || daysRemaining < 0;

  const renewalOptions = {
    monthly: 1,
    quarterly: 3,
    "half-yearly": 6,
    yearly: 12,
  };

  function getExpiryPreview() {
    const baseDate =
      expiry && expiry >= todayStart
        ? new Date(expiry)
        : new Date(todayStart);

    baseDate.setMonth(
      baseDate.getMonth() + renewalOptions[renewalPeriod]
    );

    return baseDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  const renewalLabel = (period) =>
    ({
      monthly: "Monthly — 1 Month",
      quarterly: "Quarterly — 3 Months",
      "half-yearly": "Half-Yearly — 6 Months",
      yearly: "Yearly — 12 Months",
    })[period] || period || "Not specified";

  const statusLabel = {
    pending: "⏳ Pending Verification",
    approved: "✅ Approved",
    rejected: "❌ Rejected",
  };

// CLIENT SERVICE ACCESS
const isPersonalCoaching =
  client.service_type === "video_coaching";

const showWorkoutPlan =
  !isPersonalCoaching &&
  client.enable_workout_plan === true;

const showPerformance =
  !isPersonalCoaching &&
  client.enable_performance === true;

  const initials =
    client.full_name
      ?.split(" ")
      .map((name) => name[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BE";

  return (
    <div className="page online-dashboard-page">

      {/* ONLINE MEMBER WELCOME HEADER */}

      <section className="online-welcome">

        <div className="online-welcome-top">

          <div className="online-avatar-wrap">

          {client.profile_photo && !profilePhotoError ? (
  <img
    src={client.profile_photo}
    alt={client.full_name}
    className="online-avatar"
    onError={() => setProfilePhotoError(true)}
  />
) : (
  <div className="online-avatar-placeholder">
    {initials}
  </div>
)}

            <label
              className="online-avatar-edit"
              title="Change profile picture"
              style={{
                opacity: uploadingProfilePhoto ? 0.5 : 1,
                pointerEvents: uploadingProfilePhoto ? "none" : "auto",
              }}
            >
              {uploadingProfilePhoto ? "..." : "📷"}

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleProfilePhotoUpload}
                disabled={uploadingProfilePhoto}
                hidden
              />
            </label>

          </div>

          <div className="online-welcome-info">

            <span className="online-welcome-label">
              BODY ENGINEERING · ONLINE COACHING
            </span>

            <h1>
              Welcome back,
              <br />
              <span>{client.full_name}</span>
            </h1>

            <p>Your transformation journey continues here.</p>

            <div className="online-welcome-actions">

              <span
                className={`online-status ${
                  isExpired ? "expired" : "active"
                }`}
              >
                <span className="online-status-dot"></span>
                {isExpired ? "Expired" : "Active Member"}
              </span>

              <button
                className="online-logout"
                onClick={handleLogout}
              >
                Sign Out ↗️
              </button>

            </div>
          </div>

        </div>

        <div className="online-welcome-footer">
          <span>YOUR FITNESS. YOUR JOURNEY.</span>
          <span>BODY ENGINEERING</span>
        </div>

      </section>

      {error && (
        <div className="alert alert-error">
          {error}
        </div>
      )}

      {/* MEMBERSHIP */}

      <section className="assessment-card">

        <h2>📋 My Membership</h2>

        <div className="quick-grid">

          <div className="quick-card">
            <h3>Membership Plan</h3>
            <p>{client.membership_type || "Online Coaching"}</p>
          </div>

          <div className="quick-card">
            <h3>Expiry Date</h3>
            <p>
              {expiry
                ? expiry.toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })
                : "Not set"}
            </p>
          </div>

          <div className="quick-card">
            <h3>Membership Status</h3>
            <p>
              {isExpired
                ? "🔴 Expired / Not Set"
                : daysRemaining === 0
                ? "⚠️ Expires Today"
                : `🟢 ${daysRemaining} days remaining`}
            </p>
          </div>

        </div>

      </section>

     {/* MEMBERSHIP RENEWAL */}

<div style={{ marginTop: 24 }}>

<button
  type="button"
  className="view-btn"
  onClick={() => setShowRenewal((previous) => !previous)}
  style={{
    width: "100%",
    padding: "16px 20px",
    fontSize: 16,
    fontWeight: 700,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  }}
>
  <span>
    🔄 {showRenewal ? "Hide Membership Renewal" : "Renew Membership"}
  </span>

  <span>{showRenewal ? "▲" : "▼"}</span>
</button>

{showRenewal && (
  <section
    className="assessment-card"
    style={{ marginTop: 16 }}
  >

    <h2>
      {isExpired
        ? "🚨 Renew Your Membership"
        : "🔄 Membership Renewal"}
    </h2>

    <p>
      Select your renewal period and submit your payment proof.
      Your membership will update after the owner approves payment.
    </p>

    <div
      style={{
        display: "flex",
        gap: 28,
        flexWrap: "wrap",
        marginTop: 20,
      }}
    >

      <div style={{ flex: "1 1 300px" }}>

        <label style={{ display: "block", marginBottom: 8 }}>
          Renewal Period
        </label>

        <select
          value={renewalPeriod}
          onChange={(e) => setRenewalPeriod(e.target.value)}
          disabled={
            submitting || paymentRequest?.status === "pending"
          }
          style={{
            width: "100%",
            maxWidth: 360,
            padding: 12,
            borderRadius: 10,
          }}
        >
          <option value="monthly">Monthly — 1 Month</option>
          <option value="quarterly">Quarterly — 3 Months</option>
          <option value="half-yearly">Half-Yearly — 6 Months</option>
          <option value="yearly">Yearly — 12 Months</option>
        </select>

        <p style={{ marginTop: 14 }}>
          <strong>New expiry preview:</strong>{" "}
          {getExpiryPreview()}
        </p>

        <p>
          <strong>UPI ID:</strong>{" "}
          {settings?.upi_id || "Please contact the owner"}
        </p>

        <label
          style={{ display: "block", margin: "20px 0 8px" }}
        >
          Payment Amount (₹)
        </label>

        <input
          type="number"
          min="1"
          value={paymentAmount}
          onChange={(e) => setPaymentAmount(e.target.value)}
          placeholder="Enter amount paid"
          disabled={
            submitting || paymentRequest?.status === "pending"
          }
          style={{
            width: "100%",
            maxWidth: 360,
            padding: 12,
            borderRadius: 10,
          }}
        />

        <label
          style={{ display: "block", margin: "20px 0 8px" }}
        >
          Payment Screenshot
        </label>

        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) =>
            setPaymentFile(e.target.files?.[0] || null)
          }
          disabled={
            submitting || paymentRequest?.status === "pending"
          }
        />

        {paymentFile && (
          <p style={{ marginTop: 8 }}>
            Selected: {paymentFile.name}
          </p>
        )}

        <button
          type="button"
          className="view-btn"
          onClick={handlePaymentSubmit}
          disabled={
            submitting || paymentRequest?.status === "pending"
          }
          style={{ marginTop: 18 }}
        >
          {submitting ? "Uploading..." : "💳 Submit Payment"}
        </button>

        {message && (
          <p style={{ marginTop: 14, fontWeight: 600 }}>
            {message}
          </p>
        )}

      </div>

      {qrImageUrl && (
        <div style={{ textAlign: "center", minWidth: 200 }}>
          <h3>Scan & Pay</h3>

          <img
            src={qrImageUrl}
            alt="UPI payment QR code"
            style={{
              width: 190,
              maxWidth: "100%",
              background: "#fff",
              padding: 10,
              borderRadius: 12,
            }}
          />
        </div>
      )}

    </div>

  </section>
)}

</div>

      {/* LATEST PAYMENT REQUEST */}

      {paymentRequest && (
        <section
          className="assessment-card"
          style={{ marginTop: 24 }}
        >

          <h2>💳 Latest Payment Request</h2>

          <p>
            <strong>Amount:</strong>{" "}
            ₹{Number(paymentRequest.amount || 0).toLocaleString("en-IN")}
          </p>

          <p>
            <strong>Renewal:</strong>{" "}
            {renewalLabel(paymentRequest.renewal_period)}
          </p>

          <p>
            <strong>Submitted:</strong>{" "}
            {new Date(paymentRequest.created_at).toLocaleDateString(
              "en-IN"
            )}
          </p>

          <p>
            <strong>Status:</strong>{" "}
            {statusLabel[paymentRequest.status] ||
              paymentRequest.status}
          </p>

          {paymentRequest.status === "rejected" && (
            <p>
              Your previous payment was rejected. You can submit a new
              payment request.
            </p>
          )}

        </section>
      )}

      {/* PERSONALIZED COACHING */}

      <section
        className="coaching-section"
        style={{ marginTop: 24 }}
      >

        <div className="coaching-section-header">

          <div>
            <p className="coaching-eyebrow">
              PERSONALIZED COACHING
            </p>

            <h2 className="coaching-title">
              🏆 My Coaching
            </h2>

            <p className="coaching-subtitle">
              Your personalized plans, check-ins and transformation journey.
            </p>
          </div>

        </div>

        <div className="coaching-grid">

          {/* SESSION HISTORY — PERSONAL COACHING ONLY */}

{isPersonalCoaching && (
  <div className="coaching-card">
    <div className="coaching-card-top">
      <div className="coaching-icon">
        🏋️
      </div>

      <span className="coaching-badge">
        SESSION HISTORY
      </span>
    </div>

    <div className="coaching-card-content">
      <h3>My Training Sessions</h3>

      <p>
        View your completed personal coaching sessions,
        training dates and notes from your coach.
      </p>

      <div
        style={{
          marginTop: "12px",
          padding: "14px",
          borderRadius: "12px",
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        {sessionsLoading ? (
          <p>Loading session history...</p>
        ) : (
          <>
            <strong
              style={{
                display: "block",
                fontSize: "25px",
                color: "#ff4438",
              }}
            >
              {sessions.length}
            </strong>
            <small>RECORDED SESSIONS</small>
          </>
        )}
      </div>

      <div
        style={{
          marginTop: "15px",
          display: "grid",
          gap: "12px",
        }}
      >
        {sessionsLoading ? (
          <p>Loading...</p>
        ) : sessions.length === 0 ? (
          <p style={{ opacity: 0.7 }}>
            No sessions have been recorded yet.
          </p>
        ) : (
          sessions.map((session) => (
            <div
              key={session.id}
              style={{
                padding: "14px",
                borderRadius: "12px",
                background: "#1b1b1b",
                border: "1px solid #333",
              }}
            >
              <strong style={{ color: "#ff4438" }}>
                🏋️ {session.session_type || "Training Session"}
              </strong>

              <p style={{ margin: "8px 0", fontSize: "14px" }}>
                📅{" "}
                {session.session_date
                  ? new Date(
                      `${session.session_date}T00:00:00`
                    ).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "Date not available"}
              </p>

              {session.remarks && (
                <p
                  style={{
                    margin: 0,
                    fontSize: "14px",
                    opacity: 0.75,
                    whiteSpace: "pre-wrap",
                    lineHeight: 1.5,
                  }}
                >
                  📝 {session.remarks}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  </div>
)}

          {/* DIET */}

          <div className="coaching-card">

            <div className="coaching-card-top">
              <div className="coaching-icon diet-icon">
                🥗
              </div>

              <span className="coaching-badge">
                ACTIVE PLAN
              </span>
            </div>

            <div className="coaching-card-content">

              <h3>Personalized Nutrition</h3>

              <p>
                Your personalized diet plan is available from your coach.
                Follow your nutrition plan and stay consistent with your goals.
              </p>

              <button
                type="button"
                onClick={() => navigate("/online-dashboard/diet")}
                className="coaching-card-button"
              >
                View My Diet Plan
                <span>→</span>
              </button>

            </div>

          </div>

          {/* WORKOUT */}

          {showWorkoutPlan && (
  <>
    {<div
            className="coaching-card"
            onClick={() => navigate("/online-dashboard/workout")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate("/online-dashboard/workout");
              }
            }}
          >

            <div className="coaching-card-top">
              <div className="coaching-icon workout-icon">
                💪
              </div>

              <span className="coaching-badge">
                TRAINING
              </span>
            </div>

            <div className="coaching-card-content">

              <h3>Workout Plan</h3>

              <p>
                Follow your personalized training programme designed
                by your coach for your goals.
              </p>

              <div className="coaching-card-link">
                View Workout Plan
                <span>→</span>
              </div>

            </div>

          </div>}
  </>
)}

          {/* TRAINING PERFORMANCE */}

          {showPerformance && (
  <>
    {<div
            className="coaching-card"
            onClick={() =>
              navigate("/online-dashboard/performance")
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate("/online-dashboard/performance");
              }
            }}
          >

            <div className="coaching-card-top">
              <div className="coaching-icon performance-icon">
                📊
              </div>

              <span className="coaching-badge">
                PERFORMANCE
              </span>
            </div>

            <div className="coaching-card-content">

              <h3>Training Performance</h3>

              <p>
                Track your training consistency, workout history,
                strength progress and personal records.
              </p>

              <div className="coaching-card-link">
                View Performance
                <span>→</span>
              </div>

            </div>

          </div>}
  </>
)}
          {/* MONTHLY ASSESSMENT */}

          <div
            className="coaching-card"
            onClick={() =>
              navigate("/online-dashboard/assessment")
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate("/online-dashboard/assessment");
              }
            }}
          >

            <div className="coaching-card-top">
              <div className="coaching-icon">
                📋
              </div>

              <span className="coaching-badge">
                MONTHLY
              </span>
            </div>

            <div className="coaching-card-content">

              <h3>Monthly Assessment</h3>

              <p>
                Submit your latest weight, measurements,
                progress photos and monthly update to your coach.
              </p>

              <div className="coaching-card-link">
                Complete Assessment
                <span>→</span>
              </div>

            </div>

          </div>

          {/* TRANSFORMATION */}

          <div
            className="coaching-card"
            onClick={() =>
              navigate("/online-transformation-timeline")
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate("/online-transformation-timeline");
              }
            }}
          >

            <div className="coaching-card-top">
              <div className="coaching-icon transformation-icon">
                📈
              </div>

              <span className="coaching-badge">
                PROGRESS
              </span>
            </div>

            <div className="coaching-card-content">

              <h3>Transformation</h3>

              <p>
                Track your progress, photos, measurements and results
                throughout your transformation journey.
              </p>

              <div className="coaching-card-link">
                View Transformation
                <span>→</span>
              </div>

            </div>

          </div>

        </div>

      </section>

    </div>
  );
}