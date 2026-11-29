import { Table } from "../lib/ui.jsx";

export default function ActivityLog({ db }) {
  return (
    <>
      <Table
        cols={[
          { label: "When" },
          { label: "Who" },
          { label: "Action" },
          { label: "Details" },
        ]}
        rows={(db.act || []).map((activity, index) => ({
          key: `${activity.at}-${index}`,
          cells: [activity.at, activity.user, <b>{activity.action}</b>, activity.detail],
        }))}
        empty="No activity yet."
      />
    </>
  );
}
