import { useEffect, useState } from "react";
import Header from "../components/Header";
import { useOutletContext, useParams, Link } from "react-router-dom";
import { useOnlineClient } from "../hooks/useOnlineClient";
import { useAssessments } from "../hooks/useAssessments";
import { supabase } from "../lib/supabase";
import { useOnlineWorkout } from "../hooks/useOnlineWorkout";

export default function OnlineClientProfile() {
  const { openSidebar } = useOutletContext();
  const { id } = useParams();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dietPlan, setDietPlan] = useState(null);
  const [dietLoading, setDietLoading] = useState(true);

  // SESSION TRACKER
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [savingSession, setSavingSession] = useState(false);

  const [sessionDate, setSessionDate] = useState(
    new Date().toLocaleDateString("en-CA")
  );

  const [sessionType, setSessionType] = useState("Weight Training");
  const [sessionRemarks, setSessionRemarks] = useState("");

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [editForm, setEditForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    goal: "",
    start_date: "",
    expiry_date: "",
  });

  const { client, loading } = useOnlineClient(id);

  const {
    workoutPlan,
    exercises: workoutExercises,
    loading: workoutLoading,
  } = useOnlineWorkout(id);

  const {
    assessments,
    loading: assessmentLoading,
  } = useAssessments(id);

  const latestAssessment = assessments?.[0];

  const latestPhoto =
    latestAssessment?.front_photo ||
    latestAssessment?.side_photo ||
    latestAssessment?.back_photo;

  useEffect(() => {
    loadDietPlan();
    loadSessions();
  }, [id]);

  async function loadDietPlan() {
    try {
      setDietLoading(true);

      const { data, error } = await supabase
        .from("online_diet_plans")
        .select("*")
        .eq("online_client_id", id)
        .maybeSingle();

      if (error) throw error;

      setDietPlan(data);
    } catch (error) {
      console.error("Online diet plan loading error:", error);
      setDietPlan(null);
    } finally {
      setDietLoading(false);
    }
  }

  async function loadSessions() {
    try {
      setSessionsLoading(true);

      const { data, error } = await supabase
        .from("online_client_sessions")
        .select("*")
        .eq("online_client_id", id)
        .order("session_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) throw error;

      setSessions(data || []);
    } catch (error) {
      console.error("Session loading error:", error);
      alert(error.message || "Unable to load sessions.");
    } finally {
      setSessionsLoading(false);
    }
  }

  async function handleAddSession() {
    if (!sessionDate || !sessionType) {
      alert("Please select session date and type.");
      return;
    }

    try {
      setSavingSession(true);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error("Please log in again.");

      const { error } = await supabase
        .from("online_client_sessions")
        .insert({
          online_client_id: id,
          session_date: sessionDate,
          session_type: sessionType,
          remarks: sessionRemarks.trim() || null,
          created_by: user.id,
        });

      if (error) throw error;

      setSessionRemarks("");
      alert("Training session recorded successfully! ✅");

      await loadSessions();
    } catch (error) {
      console.error("Add session error:", error);
      alert(error.message || "Unable to record session.");
    } finally {
      setSavingSession(false);
    }
  }

  async function handleDeleteSession(sessionId) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this session?"
    );

    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from("online_client_sessions")
        .delete()
        .eq("id", sessionId)
        .eq("online_client_id", id);

      if (error) throw error;

      await loadSessions();

      alert("Session deleted successfully.");
    } catch (error) {
      console.error("Delete session error:", error);
      alert(error.message || "Unable to delete session.");
    }
  }

  const startEditing = () => {
    setEditForm({
      full_name: client?.full_name || "",
      phone: client?.phone || "",
      email: client?.email || "",
      goal: client?.goal || "",
      start_date: client?.start_date || "",
      expiry_date: client?.expiry_date || "",
    });

    setEditing(true);
  };

  const handleSaveProfile = async () => {
    if (!editForm.full_name.trim()) {
      alert("Please enter the client's name.");
      return;
    }

    if (!editForm.phone.trim()) {
      alert("Please enter the client's phone number.");
      return;
    }

    setSaving(true);

    const { error } = await supabase
      .from("online_clients")
      .update({
        full_name: editForm.full_name.trim(),
        phone: editForm.phone.trim(),
        email: editForm.email.trim(),
        goal: editForm.goal.trim(),
        start_date: editForm.start_date || null,
        expiry_date: editForm.expiry_date || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      console.error("Update online client error:", error);
      alert("Could not update client profile.");
      setSaving(false);
      return;
    }

    alert("Client profile updated successfully! ✅");

    setEditing(false);
    setSaving(false);

    window.location.reload();
  };

  const handleProfilePhotoUpload = async (event) => {
    const file = event.target.files?.[0];

    if (!file || !client) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Please select an image smaller than 5 MB.");
      return;
    }

    try {
      setUploadingPhoto(true);

      const fileExt = file.name.split(".").pop();

      const filePath = `online-clients/${client.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from("profile-photos")
        .getPublicUrl(filePath);

      const photoUrl = publicUrlData.publicUrl;

      const { error: updateError } = await supabase
        .from("online_clients")
        .update({
          profile_photo: photoUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", client.id);

      if (updateError) throw updateError;

      alert("Profile photo updated successfully! ✅");

      window.location.reload();
    } catch (error) {
      console.error("Profile photo upload error:", error);
      alert(error.message || "Failed to update profile photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const dietStatStyle = {
    padding: "16px",
    borderRadius: "14px",
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.08)",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  };

  return (
    <div className="page">
      <Header
        title="Online Client"
        subtitle="Client Profile"
        onMenuClick={openSidebar}
      />

      <div className="assessment-card online-client-profile">
        {loading ? (
          <p>Loading...</p>
        ) : !client ? (
          <p>Client profile could not be found.</p>
        ) : (
          <>
            {/* PROFILE PHOTO */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                marginBottom: "35px",
              }}
            >
              <h3 style={{ marginBottom: "15px" }}>
                👤 Profile Photo
              </h3>

              {client?.profile_photo ? (
                <img
                  src={client.profile_photo}
                  alt={client.full_name}
                  style={{
                    width: "180px",
                    height: "180px",
                    objectFit: "cover",
                    borderRadius: "50%",
                    border: "4px solid #ff3b30",
                    boxShadow: "0 0 25px rgba(255,59,48,.35)",
                    marginBottom: "18px",
                  }}
                />
              ) : (
                <div
                  style={{
                    width: "180px",
                    height: "180px",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg,#ff4d4d,#ff8a00)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "55px",
                    fontWeight: "700",
                    color: "#fff",
                    marginBottom: "18px",
                  }}
                >
                  {client?.full_name
                    ?.split(" ")
                    .map((n) => n[0])
                    .join("")
                    .substring(0, 2)
                    .toUpperCase()}
                </div>
              )}

              <label
                className="btn btn-primary"
                style={{
                  cursor: uploadingPhoto ? "not-allowed" : "pointer",
                  opacity: uploadingPhoto ? 0.6 : 1,
                }}
              >
                {uploadingPhoto
                  ? "Uploading..."
                  : "📷 Change Profile Photo"}

                <input
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePhotoUpload}
                  disabled={uploadingPhoto}
                  style={{ display: "none" }}
                />
              </label>
            </div>

            {/* LATEST PROGRESS PHOTO */}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginBottom: "25px",
              }}
            >
              {latestPhoto ? (
                <img
                  src={latestPhoto}
                  alt="Progress"
                  style={{
                    width: "180px",
                    height: "180px",
                    objectFit: "cover",
                    borderRadius: "20px",
                    border: "3px solid #ff3b30",
                    boxShadow: "0 0 20px rgba(255,59,48,.35)",
                  }}
                />
              ) : (
                <div
                  style={{
                    width: "180px",
                    height: "180px",
                    borderRadius: "20px",
                    background: "#1b2432",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#888",
                    fontSize: "18px",
                  }}
                >
                  📷 No Photo
                </div>
              )}
            </div>

            <h2>{client?.full_name}</h2>
            <p>📞 {client?.phone}</p>
            <p>📧 {client?.email}</p>
            <p>🎯 Goal: {client?.goal}</p>

            <br />

            {/* RESPONSIVE FITNESS STATS */}
            <div className="online-profile-stats">
              <div className="assessment-card">
                <h4>⚖️ Weight</h4>
                <h2>{latestAssessment?.weight || "-"} kg</h2>
              </div>

              <div className="assessment-card">
                <h4>🔥 Body Fat</h4>
                <h2>{latestAssessment?.body_fat || "-"}%</h2>
              </div>

              <div className="assessment-card">
                <h4>📅 Assessments</h4>
                <h2>{assessments?.length || 0}</h2>
              </div>

              <div className="assessment-card">
                <h4>🏆 Status</h4>
                <h2>{client?.status || "-"}</h2>
              </div>
            </div>

            {/* =========================
                DIET PLAN
            ========================= */}
            <div
              className="assessment-card"
              style={{
                marginTop: "30px",
                marginBottom: "25px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "20px",
                  gap: "15px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h2 style={{ margin: 0 }}>🥗 Diet Plan</h2>
                  <p style={{ margin: "6px 0 0", opacity: 0.65 }}>
                    Current nutrition plan
                  </p>
                </div>

                <Link
                  to={`/online-clients/${id}/diet-plan`}
                  className="btn btn-primary"
                >
                  ✏️ Edit Diet Plan
                </Link>
              </div>

              {dietLoading ? (
                <p style={{ opacity: 0.7 }}>Loading diet plan...</p>
              ) : !dietPlan ? (
                <div
                  style={{
                    padding: "25px",
                    borderRadius: "14px",
                    background: "#1b1b1b",
                    border: "1px solid #333",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: "36px", marginBottom: "10px" }}>
                    🥗
                  </div>

                  <p style={{ marginBottom: "15px", opacity: 0.7 }}>
                    No diet plan has been created yet.
                  </p>

                  <Link
                    to={`/online-clients/${id}/diet-plan`}
                    className="btn btn-primary"
                  >
                    ➕ Create Diet Plan
                  </Link>
                </div>
              ) : (
                <>
                  {/* NUTRITION SUMMARY */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: "12px",
                      marginBottom: "25px",
                    }}
                  >
                    <div style={dietStatStyle}>
                      <span>🎯 Goal</span>
                      <strong>{dietPlan.goal || "-"}</strong>
                    </div>

                    <div style={dietStatStyle}>
                      <span>🔥 Calories</span>
                      <strong>
                        {dietPlan.calories
                          ? `${dietPlan.calories} kcal`
                          : "-"}
                      </strong>
                    </div>

                    <div style={dietStatStyle}>
                      <span>💪 Protein</span>
                      <strong>
                        {dietPlan.protein ? `${dietPlan.protein} g` : "-"}
                      </strong>
                    </div>

                    <div style={dietStatStyle}>
                      <span>🍚 Carbs</span>
                      <strong>
                        {dietPlan.carbs ? `${dietPlan.carbs} g` : "-"}
                      </strong>
                    </div>

                    <div style={dietStatStyle}>
                      <span>🥑 Fats</span>
                      <strong>
                        {dietPlan.fats ? `${dietPlan.fats} g` : "-"}
                      </strong>
                    </div>

                    <div style={dietStatStyle}>
                      <span>💧 Water</span>
                      <strong>{dietPlan.water_target || "-"}</strong>
                    </div>
                  </div>

                  {/* DAILY MEALS */}
                  <h3 style={{ marginBottom: "15px" }}>
                    🍽️ Daily Meals
                  </h3>

                  <div style={{ display: "grid", gap: "12px" }}>
                    <DietMeal
                      icon="🌅"
                      title="Breakfast"
                      value={dietPlan.breakfast}
                    />

                    <DietMeal
                      icon="🍎"
                      title="Mid-Morning"
                      value={dietPlan.mid_morning}
                    />

                    <DietMeal
                      icon="🍱"
                      title="Lunch"
                      value={dietPlan.lunch}
                    />

                    <DietMeal
                      icon="☕"
                      title="Evening Snack"
                      value={dietPlan.evening_snack}
                    />

                    <DietMeal
                      icon="🌙"
                      title="Dinner"
                      value={dietPlan.dinner}
                    />
                  </div>

                  {/* COACH NOTES */}
                  {dietPlan.coach_notes && (
                    <div
                      style={{
                        marginTop: "20px",
                        padding: "18px",
                        borderRadius: "14px",
                        background: "rgba(255,68,56,0.08)",
                        border: "1px solid rgba(255,68,56,0.3)",
                      }}
                    >
                      <h3 style={{ marginTop: 0 }}>📝 Coach Notes</h3>

                      <p
                        style={{
                          marginBottom: 0,
                          whiteSpace: "pre-wrap",
                          lineHeight: 1.6,
                        }}
                      >
                        {dietPlan.coach_notes}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* =========================
                WORKOUT PLAN
            ========================= */}
            <div
              className="assessment-card"
              style={{
                marginTop: "30px",
                marginBottom: "25px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "20px",
                  gap: "15px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h2 style={{ margin: 0 }}>💪 Workout Plan</h2>
                  <p style={{ margin: "6px 0 0", opacity: 0.65 }}>
                    Current training program
                  </p>
                </div>

                <Link
                  to={
                    workoutPlan
                      ? `/online-clients/${id}/workout/${workoutPlan.id}/edit`
                      : `/online-clients/${id}/workout/add`
                  }
                  className="btn btn-primary"
                >
                  {workoutPlan ? "✏️ Edit Workout" : "➕ Create Workout"}
                </Link>
              </div>

              {workoutLoading ? (
                <p style={{ opacity: 0.7 }}>Loading workout plan...</p>
              ) : !workoutPlan ? (
                <div
                  style={{
                    padding: "25px",
                    borderRadius: "14px",
                    background: "#1b1b1b",
                    border: "1px solid #333",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: "36px", marginBottom: "10px" }}>
                    💪
                  </div>

                  <p style={{ marginBottom: "15px", opacity: 0.7 }}>
                    No workout plan has been created yet.
                  </p>

                  <Link
                    to={`/online-clients/${id}/workout/add`}
                    className="btn btn-primary"
                  >
                    ➕ Create Workout Plan
                  </Link>
                </div>
              ) : (
                <>
                  {/* WORKOUT SUMMARY */}
                  <div
                    style={{
                      padding: "20px",
                      borderRadius: "16px",
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.08)",
                      marginBottom: "25px",
                    }}
                  >
                    <h2 style={{ marginTop: 0 }}>
                      {workoutPlan.plan_name}
                    </h2>

                    {workoutPlan.goal && (
                      <p>
                        🎯 <strong>Goal:</strong> {workoutPlan.goal}
                      </p>
                    )}

                    {workoutPlan.coach_notes && (
                      <p
                        style={{
                          marginBottom: 0,
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        📝 <strong>Coach's Notes:</strong>{" "}
                        {workoutPlan.coach_notes}
                      </p>
                    )}
                  </div>

                  {/* EXERCISES GROUPED BY DAY */}
                  {Array.from(
                    new Set(
                      (workoutExercises || []).map(
                        (exercise) => exercise.day_name
                      )
                    )
                  ).map((dayName) => {
                    const dayExercises = (workoutExercises || []).filter(
                      (exercise) => exercise.day_name === dayName
                    );

                    return (
                      <div
                        key={dayName}
                        style={{ marginBottom: "25px" }}
                      >
                        <h3 style={{ marginBottom: "15px" }}>
                          🏋️ {dayName}
                        </h3>

                        <div style={{ display: "grid", gap: "12px" }}>
                          {dayExercises.map((exercise, index) => (
                            <div
                              key={exercise.id}
                              style={{
                                padding: "18px",
                                borderRadius: "14px",
                                background: "#1b1b1b",
                                border: "1px solid #333",
                              }}
                            >
                              <h3
                                style={{
                                  marginTop: 0,
                                  marginBottom: "15px",
                                }}
                              >
                                {index + 1}. {exercise.exercise_name}
                              </h3>

                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns:
                                    "repeat(auto-fit, minmax(100px, 1fr))",
                                  gap: "10px",
                                }}
                              >
                                <div>
                                  <small>SETS</small>
                                  <strong
                                    style={{
                                      display: "block",
                                      marginTop: "4px",
                                    }}
                                  >
                                    {exercise.sets ?? "-"}
                                  </strong>
                                </div>

                                <div>
                                  <small>REPS</small>
                                  <strong
                                    style={{
                                      display: "block",
                                      marginTop: "4px",
                                    }}
                                  >
                                    {exercise.reps || "-"}
                                  </strong>
                                </div>

                                <div>
                                  <small>WEIGHT</small>
                                  <strong
                                    style={{
                                      display: "block",
                                      marginTop: "4px",
                                    }}
                                  >
                                    {exercise.weight || "-"}
                                  </strong>
                                </div>

                                <div>
                                  <small>REST</small>
                                  <strong
                                    style={{
                                      display: "block",
                                      marginTop: "4px",
                                    }}
                                  >
                                    {exercise.rest || "-"}
                                  </strong>
                                </div>

                                <div>
                                  <small>TEMPO</small>
                                  <strong
                                    style={{
                                      display: "block",
                                      marginTop: "4px",
                                    }}
                                  >
                                    {exercise.tempo || "-"}
                                  </strong>
                                </div>
                              </div>

                              {exercise.notes && (
                                <div
                                  style={{
                                    marginTop: "15px",
                                    padding: "12px",
                                    borderRadius: "10px",
                                    background: "rgba(255,68,56,0.08)",
                                  }}
                                >
                                  📝 {exercise.notes}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {/* =========================
                SESSION TRACKER
            ========================= */}
            <div
              className="assessment-card online-session-card"
              style={{
                marginTop: "30px",
                marginBottom: "25px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "15px",
                  marginBottom: "22px",
                }}
              >
                <div>
                  <h2 style={{ margin: 0 }}>🏋️ Session Tracker</h2>
                  <p style={{ opacity: 0.65, marginBottom: 0 }}>
                    Record and monitor completed training sessions
                  </p>
                </div>

                <div
                  style={{
                    background: "rgba(255,68,56,0.12)",
                    border: "1px solid rgba(255,68,56,0.35)",
                    borderRadius: "14px",
                    padding: "12px 20px",
                    textAlign: "center",
                  }}
                >
                  <strong
                    style={{
                      fontSize: "26px",
                      color: "#ff4438",
                    }}
                  >
                    {sessions.length}
                  </strong>
                  <div style={{ fontSize: "12px", opacity: 0.7 }}>
                    TOTAL SESSIONS
                  </div>
                </div>
              </div>

              {/* RECORD SESSION */}
              <div className="online-session-form">
                <h3 style={{ marginTop: 0 }}>
                  ➕ Record Completed Session
                </h3>

                <label style={{ display: "block", marginBottom: "8px" }}>
                  Session Date
                </label>

                <input
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "13px",
                    borderRadius: "10px",
                    marginBottom: "18px",
                    boxSizing: "border-box",
                  }}
                />

                <label style={{ display: "block", marginBottom: "8px" }}>
                  Session Type
                </label>

                <select
                  value={sessionType}
                  onChange={(e) => setSessionType(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "13px",
                    borderRadius: "10px",
                    marginBottom: "18px",
                    boxSizing: "border-box",
                  }}
                >
                  <option>Weight Training</option>
                  <option>Kickboxing</option>
                  <option>CrossFit</option>
                  <option>Cardio</option>
                  <option>HIIT</option>
                  <option>Yoga</option>
                  <option>Functional Training</option>
                  <option>Mobility</option>
                  <option>Other</option>
                </select>

                <label style={{ display: "block", marginBottom: "8px" }}>
                  Remarks (Optional)
                </label>

                <textarea
                  value={sessionRemarks}
                  onChange={(e) => setSessionRemarks(e.target.value)}
                  placeholder="Add training notes..."
                  rows={3}
                  style={{
                    width: "100%",
                    padding: "13px",
                    borderRadius: "10px",
                    boxSizing: "border-box",
                    marginBottom: "18px",
                  }}
                />

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleAddSession}
                  disabled={savingSession}
                >
                  {savingSession ? "Saving..." : "✅ Mark Session Done"}
                </button>
              </div>

              {/* SESSION HISTORY */}
              <h3>📅 Session History</h3>

              {sessionsLoading ? (
                <p>Loading sessions...</p>
              ) : sessions.length === 0 ? (
                <div
                  style={{
                    padding: "25px",
                    borderRadius: "14px",
                    background: "#1b1b1b",
                    textAlign: "center",
                    border: "1px solid #333",
                  }}
                >
                  <div style={{ fontSize: "35px" }}>🏋️</div>
                  <p>No training sessions recorded yet.</p>
                </div>
              ) : (
                <div style={{ display: "grid", gap: "12px" }}>
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      className="online-session-history-item"
                      style={{
                        padding: "18px",
                        borderRadius: "14px",
                        background: "#1b1b1b",
                        border: "1px solid #333",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            color: "#ff4438",
                            fontWeight: "700",
                            marginBottom: "7px",
                          }}
                        >
                          🏋️ {session.session_type}
                        </div>

                        <div style={{ fontSize: "14px", opacity: 0.75 }}>
                          📅{" "}
                          {new Date(
                            `${session.session_date}T00:00:00`
                          ).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>

                        {session.remarks && (
                          <p
                            style={{
                              marginBottom: 0,
                              marginTop: "9px",
                              whiteSpace: "pre-wrap",
                              opacity: 0.75,
                            }}
                          >
                            📝 {session.remarks}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleDeleteSession(session.id)}
                        style={{
                          color: "#ff6259",
                          borderColor: "rgba(255,68,56,0.4)",
                        }}
                      >
                        🗑 Delete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* RESPONSIVE PROFILE ACTIONS */}
            <div className="online-profile-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={startEditing}
              >
                ✏️ Edit Profile
              </button>

              <Link
                to={`/online-clients/${id}/timeline`}
                className="btn btn-secondary"
              >
                📈 View Timeline
              </Link>

              <Link
                to={`/online-clients/${id}/workout/add`}
                className="btn btn-primary"
              >
                💪 Workout Plan
              </Link>

              <Link
                to={`/online-clients/${id}/performance`}
                className="btn btn-secondary"
              >
                📊 Performance
              </Link>
            </div>
          </>
        )}
      </div>

      {/* =========================
          EDIT PROFILE MODAL
      ========================= */}
      {editing && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.78)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px",
          }}
          onClick={() => {
            if (!saving) setEditing(false);
          }}
        >
          <div
            className="assessment-card online-edit-modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "520px",
              padding: "32px",
              borderRadius: "22px",
              boxSizing: "border-box",
              boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
            }}
          >
            {/* MODAL HEADER */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "28px",
                gap: "12px",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "26px" }}>
                  ✏️ Edit Client Profile
                </h2>

                <p
                  style={{
                    marginTop: "6px",
                    marginBottom: 0,
                    opacity: 0.65,
                    fontSize: "14px",
                  }}
                >
                  Update your client's information
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={saving}
                style={{
                  border: "none",
                  background: "rgba(255,255,255,0.08)",
                  color: "#fff",
                  width: "38px",
                  height: "38px",
                  borderRadius: "50%",
                  fontSize: "20px",
                  cursor: saving ? "not-allowed" : "pointer",
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>

            {/* FULL NAME */}
            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                👤 Full Name
              </label>

              <input
                type="text"
                value={editForm.full_name}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    full_name: e.target.value,
                  })
                }
                disabled={saving}
                style={modalInputStyle}
              />
            </div>

            {/* PHONE */}
            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                📞 Phone Number
              </label>

              <input
                type="tel"
                value={editForm.phone}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    phone: e.target.value,
                  })
                }
                disabled={saving}
                placeholder="10-digit mobile number"
                style={modalInputStyle}
              />
            </div>

            {/* EMAIL */}
            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                📧 Email Address
              </label>

              <input
                type="email"
                value={editForm.email}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    email: e.target.value,
                  })
                }
                disabled={saving}
                placeholder="client@email.com"
                style={modalInputStyle}
              />
            </div>

            {/* GOAL AND MEMBERSHIP DATES */}
            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                🎯 Fitness Goal
              </label>

              <input
                type="text"
                value={editForm.goal}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    goal: e.target.value,
                  })
                }
                disabled={saving}
                placeholder="e.g. Muscle Gain"
                style={modalInputStyle}
              />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                Membership Start Date
              </label>

              <input
                type="date"
                value={editForm.start_date}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    start_date: e.target.value,
                  })
                }
                disabled={saving}
                style={modalInputStyle}
              />
            </div>

            <div style={{ marginBottom: "24px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "600",
                }}
              >
                Membership End Date
              </label>

              <input
                type="date"
                value={editForm.expiry_date}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    expiry_date: e.target.value,
                  })
                }
                disabled={saving}
                style={modalInputStyle}
              />
            </div>

            {/* MODAL BUTTONS */}
            <div
              style={{
                display: "flex",
                gap: "12px",
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditing(false)}
                disabled={saving}
                style={{ minWidth: "110px" }}
              >
                Cancel
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveProfile}
                disabled={saving}
                style={{ minWidth: "150px" }}
              >
                {saving ? "Saving..." : "💾 Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================
   EDIT MODAL INPUT STYLE
========================= */

const modalInputStyle = {
  width: "100%",
  padding: "14px 16px",
  borderRadius: "12px",
  border: "1px solid #444",
  background: "#1e1e1e",
  color: "#fff",
  fontSize: "16px",
  boxSizing: "border-box",
};

/* =========================
   DIET PLAN STYLES
========================= */

const dietMealStyle = {
  padding: "16px",
  borderRadius: "14px",
  background: "#1b1b1b",
  border: "1px solid #333",
};

/* =========================
   DIET MEAL COMPONENT
========================= */

function DietMeal({ icon, title, value }) {
  return (
    <div style={dietMealStyle}>
      <div
        style={{
          fontWeight: "700",
          marginBottom: "8px",
        }}
      >
        {icon} {title}
      </div>

      <div
        style={{
          whiteSpace: "pre-wrap",
          lineHeight: "1.6",
          opacity: value ? 1 : 0.5,
        }}
      >
        {value || "Not added yet"}
      </div>
    </div>
  );
}