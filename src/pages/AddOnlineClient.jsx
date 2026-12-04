import Header from "../components/Header";
import { useOutletContext, useNavigate } from "react-router-dom";
import { useState } from "react";
import { addOnlineClient } from "../services/onlineClientServices";

export default function AddOnlineClient() {
  const { openSidebar } = useOutletContext();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    goal: "",
    package_type: "",

    service_type: "workout_plan_only",
    start_date: "",
    expiry_date: "",

    enable_workout_plan: true,
    enable_performance: true,
  });

  const [saving, setSaving] = useState(false);

  function handleChange(e) {
    const { name, value, type, checked } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function generatePassword() {
    return Math.random().toString(36).slice(-8);
  }

  async function handleSave() {
    if (!form.full_name.trim()) {
      alert("Please enter the client's full name.");
      return;
    }

    if (!form.phone.trim()) {
      alert("Please enter the client's phone number.");
      return;
    }

    if (!form.email.trim()) {
      alert("Please enter the client's email address.");
      return;
    }

    if (form.start_date && form.expiry_date) {
      if (form.expiry_date < form.start_date) {
        alert("Expiry date cannot be earlier than start date.");
        return;
      }
    }

    try {
      setSaving(true);

      const password = generatePassword();

      const isPersonalCoaching =
        form.service_type === "video_coaching";

      await addOnlineClient({
        ...form,
        password,
        type: "online",

        start_date: form.start_date || null,
        expiry_date: form.expiry_date || null,

        // Personal coaching clients use Session Tracker only.
        enable_workout_plan: isPersonalCoaching
          ? false
          : form.enable_workout_plan,

        enable_performance: isPersonalCoaching
          ? false
          : form.enable_performance,
      });

      alert(
        `✅ Online client added!

Email: ${form.email}

Password: ${password}`
      );

      navigate("/online-clients");
    } catch (err) {
      console.error("Add online client error:", err);

      alert(
        err.message ||
          "Unable to add online client. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const isPersonalCoaching =
    form.service_type === "video_coaching";

  return (
    <div className="page">
      <Header
        title="Add Online Client"
        subtitle="Register a new online coaching client"
        onMenuClick={openSidebar}
      />

      <div className="assessment-card">
        <h2>New Online Client</h2>

        {/* CLIENT INFORMATION */}
        <h3>👤 Client Information</h3>

        <div className="form-group">
          <label>Full Name</label>
          <input
            type="text"
            name="full_name"
            value={form.full_name}
            onChange={handleChange}
            placeholder="Enter full name"
          />
        </div>

        <div className="form-group">
          <label>Phone</label>
          <input
            type="tel"
            name="phone"
            value={form.phone}
            onChange={handleChange}
            placeholder="Phone number"
          />
        </div>

        <div className="form-group">
          <label>Email</label>
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="Email address"
          />
        </div>

        <div className="form-group">
          <label>Fitness Goal</label>
          <input
            type="text"
            name="goal"
            value={form.goal}
            onChange={handleChange}
            placeholder="Weight Loss / Muscle Gain"
          />
        </div>

        <div className="form-group">
          <label>Package Type</label>
          <input
            type="text"
            name="package_type"
            value={form.package_type}
            onChange={handleChange}
            placeholder="Monthly / Quarterly"
          />
        </div>

        <hr />

        {/* SERVICE TYPE */}
        <h3>🎯 Online Coaching Service</h3>

        <div className="form-group">
          <label>Choose Service Type</label>

          <select
            name="service_type"
            value={form.service_type}
            onChange={handleChange}
          >
            <option value="video_coaching">
              Personal Coaching — Video Call
            </option>

            <option value="workout_plan_only">
              Workout Plan Only
            </option>
          </select>
        </div>

        <div
          style={{
            padding: "16px",
            borderRadius: "12px",
            background: "rgba(255,68,56,0.08)",
            border: "1px solid rgba(255,68,56,0.25)",
            marginBottom: "22px",
          }}
        >
          {isPersonalCoaching ? (
            <>
              <strong>📹 Personal Coaching</strong>
              <p style={{ marginBottom: 0, opacity: 0.75 }}>
                Live video coaching with Session Tracker.
                Workout Plan and Performance sections
                will not be displayed.
              </p>
            </>
          ) : (
            <>
              <strong>💪 Workout Plan Only</strong>
              <p style={{ marginBottom: 0, opacity: 0.75 }}>
                Self-guided training with Workout Plan
                and Performance sections. No Session Tracker.
              </p>
            </>
          )}
        </div>

        <hr />

        {/* COACHING DATES */}
        <h3>📅 Membership / Coaching Dates</h3>

        <div className="form-group">
          <label>Start Date</label>
          <input
            type="date"
            name="start_date"
            value={form.start_date}
            onChange={handleChange}
          />
        </div>

        <div className="form-group">
          <label>Expiry Date</label>
          <input
            type="date"
            name="expiry_date"
            value={form.expiry_date}
            onChange={handleChange}
            min={form.start_date || undefined}
          />
        </div>

        {/* ADDITIONAL FEATURES */}
        {!isPersonalCoaching && (
          <>
            <hr />

            <h3>⚙️ Additional Features</h3>

            <p style={{ opacity: 0.7 }}>
              Choose which features this client can access.
            </p>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "16px",
                marginTop: "18px",
                marginBottom: "25px",
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  name="enable_workout_plan"
                  checked={form.enable_workout_plan}
                  onChange={handleChange}
                  style={{ width: "18px", height: "18px" }}
                />

                <span>💪 Enable Workout Plan</span>
              </label>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  name="enable_performance"
                  checked={form.enable_performance}
                  onChange={handleChange}
                  style={{ width: "18px", height: "18px" }}
                />

                <span>📊 Enable Performance</span>
              </label>
            </div>
          </>
        )}

        {/* SAVE */}
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving..." : "Save Online Client"}
        </button>
      </div>
    </div>
  );
}