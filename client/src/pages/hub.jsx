import { useStore } from "../store.jsx";
import { ServiceCard } from "../components.jsx";

export function ServicesHub() {
  const { user } = useStore();
  const isStaffOrAdmin = user.role === "staff" || user.role === "admin";

  return (
    <div className="wrap dash">
      <h1 className="page-title">Services</h1>
      <p className="muted" style={{ marginBottom: 24 }}>Everything hostel life needs, in one place.</p>

      <div className="service-grid">
        <ServiceCard to="/mess" icon="🍽️" tone="orange"
          title="Mess Menu"
          text={isStaffOrAdmin ? "Edit the weekly menu and review student suggestions." : "This week's menu, veg/non-veg/special, and caterer info."} />
        <ServiceCard to="/lostfound" icon="🔎" tone="brand"
          title="Lost & Found"
          text={isStaffOrAdmin ? "Verify claims with OTP and manage found items." : "Search reported items or post one you found."} />
        <ServiceCard to="/emergency" icon="🚑" tone="red"
          title="Emergency Healthcare"
          text={isStaffOrAdmin ? "View and respond to ambulance & medical requests." : "Request an ambulance or medical help instantly."} />
        <ServiceCard to="/announcements" icon="📢" tone="purple"
          title="Announcements"
          text={isStaffOrAdmin ? "Post events, screenings and notices for students." : "Events, screenings, and notices from the hostel office."} />
        <ServiceCard to="/cleaning" icon="🧹" tone="green"
          title="Room Cleaning"
          text={isStaffOrAdmin ? "Manage cleaning bookings and see ratings." : "Book a cleaning slot for your room and rate the service."} />
        <ServiceCard to="/laundry" icon="🧺" tone="blue"
          title="Laundry Service"
          text={isStaffOrAdmin ? "Track laundry tokens and update wash status." : "Track washes left this year, tokens, and pickup status."} />
        <ServiceCard to="/polls" icon="🗳️" tone="amber"
          title="Polls & Voting"
          text={isStaffOrAdmin ? "Create polls for menu, events and facilities." : "Vote on weekend menu, hostel events and new facilities."} />
        <ServiceCard to="/support" icon="☎️" tone="navy"
          title="Help & Support"
          text="Phone numbers and emails for warden, security, health center and more." />
        {user.role === "student" && (
          <ServiceCard to="/student/new" icon="📶" tone="brand"
            title="WiFi / Internet Issue"
            text="Quick-report a WiFi or internet problem — routed straight to the network team." />
        )}
      </div>
    </div>
  );
}
