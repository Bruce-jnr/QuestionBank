export default function AdminRecordDetails({ fields, children }) {
  return (
    <details className="record-mobile admin-record-details">
      <summary>Details</summary>
      <dl>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="dashboard-actions">{children}</div>
    </details>
  );
}
