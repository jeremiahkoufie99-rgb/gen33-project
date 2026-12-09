// components/StatCard.jsx
// Reusable KPI summary card used on the Dashboard.
// Props:
//   label   — short description (e.g. "Total Members")
//   value   — the displayed number or text
//   icon    — emoji or icon string
//   change  — e.g. "+12%" string (optional)
//   trend   — "up" | "down" (controls color of the change badge)
//   color   — "purple" | "teal" | "amber" | "rose" (controls accent stripe)
import '../App.css';

const StatCard = ({ label, value, icon, change, trend = 'up', color = 'purple' }) => {
  return (
    <div className={`stat-card ${color}`}>
      <div className="stat-card-body">
        <p className="stat-card-label">{label}</p>
        <p className="stat-card-value">{value}</p>
        {change && (
          <span className={`stat-card-change ${trend}`}>
            {trend === 'up' ? '↑' : '↓'} {change}
          </span>
        )}
      </div>
      <div className="stat-card-icon">{icon}</div>
    </div>
  );
};

export default StatCard;
