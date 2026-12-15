export const initialSlides = [
    {
      title: "Generation of Value",
      subtitle: "",
      description: "Welcome to the official youth ministry of Praise Christian Centre Matero",
      primaryBtn: { text: "Explore our Shop", link: "/shop" },
      secondaryBtn: { text: "Join us this Sunday", link: "/about#church-details" }
    },
    {
      title: "2026, Year of Gratitude",
      subtitle: "Giving Thanks to God in All Things",
      description: "This year, we focus on acknowledging God's faithfulness and developing a lifestyle of gratitude",
      primaryBtn: { text: "See Our Products", link: "/shop" },
      secondaryBtn: { text: "Discover More", link: "/about" }
    },
    {
      title: "Winning 100,000 Souls",
      subtitle: "Our Mission",
      description: "We are committed to soul-winning and spreading the Gospel to impact nations for Christ",
      primaryBtn: { text: "Get Involved", link: "/#ministries" },
      secondaryBtn: { text: "Declaration", link: "/#declaration" }
    }
  ];

export const initialEvents = [
    {
      id: 1,
      title: "Youth Worship Night",
      date: "July 31, 2026",
      time: "20:00 to 05:00",
      location: "Praise Christian Centre Matero",
      description: "Join us for an night of powerful worship, praise, and intimate fellowship with God. A night dedicated to seeking His presence.",
      category: "Special",
      highlight: false,
      isPast: true
    },
    {
      id: 2,
      title: "August Month of Prayer",
      date: "August 1-30, 2026",
      time: "17:00 to 19:00",
      location: "Praise Christian Centre Matero",
      description: "A dedicated month of intense prayer and intercession. Every Monday to Friday, we gather to seek God's face for our nation, community, and generation.",
      category: "Monthly",
      highlight: false,
      isPast: true
    },
    {
      id: 3,
      title: "Youth Sunday",
      date: "September 13, 2026",
      time: "08:00 to 13:00",
      location: "Praise Christian Centre Matero",
      description: "THE BIGGEST EVENT OF THE YEAR! A special Sunday dedicated to the youth. Full youth service with worship, word, and celebration. Don't miss it!",
      category: "Special",
      highlight: true,
      hasDetails: true,
      theme: "Be Exceptional",
      dressCode: "Vintage Excellence",
      themeScripture: "1 Timothy 4:12",
      activities: ["Drama", "Poetry", "Dance", "Debate", "Praise and Worship", "Mystery Box"]
    },
    {
      id: 4,
      title: "Generation of Value Tour",
      date: "October (Date TBC)",
      time: "To be communicated",
      location: "To be communicated",
      description: "Join us for the highly anticipated Generation of Value Tour! Get ready for an impactful time of fellowship, ministry, and spreading the message of purpose across different locations. More details coming soon.",
      category: "Special",
      highlight: false
    },
    {
      id: 5,
      title: "Transformed Youth Camp",
      date: "December (Date TBC)",
      time: "To be communicated",
      location: "To be communicated",
      description: "An inter-church youth camp aimed at transforming lives. Fees and exact location to be communicated soon. Don't miss this life-changing experience!",
      category: "Special",
      highlight: false
    }
  ];

export function downloadCalendar(events, showMessage) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GOV//Events//EN'];
  const escape = value => (value || '').replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll(',', '\\,').replaceAll(';', '\\;');
  const generatedAt = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  for (const event of events) {
    const date = new Date(event.date);
    if (!Number.isFinite(date.getTime()) || !/\d{4}/.test(event.date)) continue;
    lines.push('BEGIN:VEVENT', `UID:gov-event-${event.id}`, `DTSTAMP:${generatedAt}`,
      `DTSTART;VALUE=DATE:${date.toISOString().slice(0, 10).replaceAll('-', '')}`,
      `SUMMARY:${escape(event.title)}`, `LOCATION:${escape(event.location)}`, 'END:VEVENT');
  }
  if (lines.length === 3) return showMessage('No events with confirmed dates are available yet.');
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([[...lines, 'END:VCALENDAR', ''].join('\r\n')], { type: 'text/calendar' }));
  link.href = url;
  link.download = 'gov-events.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
