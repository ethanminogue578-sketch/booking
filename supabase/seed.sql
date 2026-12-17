-- The 27 rooms. r = rules: q quiet, s staff induction, a art, d default.
insert into public.rooms (slug,name,building,floor,room_type,capacity,open_time,close_time,max_minutes,description,equipment,accessibility,rules)
select s,n,'Pithay Studios',f,t,cap,o::time,'18:00',m,d,coalesce(string_to_array(nullif(e,''),';'),'{}'),coalesce(string_to_array(nullif(a,''),';'),'{}'),
 case r when 'q' then 'Keep noise low. No food at desks.' when 's' then 'Staff induction needed before first use. No food or drink.' when 'a' then 'Clean up materials before you leave.' else 'Leave the room as you found it. Cancel if you cannot make it.' end
from (values
('pod-1','Study Pod 1','Floor 1','Study Pod',2,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets','Quiet Zone;Wheelchair Accessible','q'),
('pod-2','Study Pod 2','Floor 1','Study Pod',2,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets;Monitor','Quiet Zone;Wheelchair Accessible','q'),
('pod-3','Study Pod 3','Floor 1','Study Pod',2,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets','Quiet Zone','q'),
('pod-4','Study Pod 4','Floor 1','Study Pod',4,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets;Monitor','Quiet Zone','q'),
('pod-5','Study Pod 5','Floor 1','Study Pod',4,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets','Quiet Zone','q'),
('pod-6','Study Pod 6','Floor 1','Study Pod',4,'08:30',120,'Small enclosed pod for focused work or a quick catch-up.','Power Outlets;Monitor','Quiet Zone','q'),
('group-1','Group Project Room 1','Floor 2','Group Project Room',6,'08:30',120,'Collaborative space for planning, critiques and team projects.','Whiteboard;Smart Screen;Power Outlets','Wheelchair Accessible','d'),
('group-2','Group Project Room 2','Floor 2','Group Project Room',6,'08:30',120,'Collaborative space for planning, critiques and team projects.','Whiteboard;Power Outlets','Wheelchair Accessible','d'),
('group-3','Group Project Room 3','Floor 2','Group Project Room',8,'08:30',120,'Collaborative space for planning, critiques and team projects.','Whiteboard;Smart Screen;Power Outlets','Wheelchair Accessible','d'),
('group-4','Group Project Room 4','Floor 2','Group Project Room',8,'08:30',120,'Collaborative space for planning, critiques and team projects.','Smart Screen;Dual Monitors;Power Outlets','Wheelchair Accessible','d'),
('media-lab-a','Media Lab A','Floor 2','Computer Lab',20,'08:30',180,'iMac suite with Adobe Creative Cloud.','iMacs;Smart Screen;Power Outlets','Wheelchair Accessible','d'),
('media-lab-b','Media Lab B','Floor 2','Computer Lab',16,'08:30',180,'iMac suite for editing and design.','iMacs;Dual Monitors;Power Outlets','Wheelchair Accessible','d'),
('games-lab-a','Games Lab A','Floor 3','Computer Lab',20,'08:30',180,'Gaming PCs with Unreal Engine, Unity and Blender.','Gaming PCs;Dual Monitors;VR Headsets;Power Outlets','Wheelchair Accessible','d'),
('computing-lab','Computing Lab','Floor 3','Computer Lab',20,'08:30',180,'High-spec PCs with programming, networking and security tools.','Gaming PCs;Dual Monitors;Whiteboard;Power Outlets','Wheelchair Accessible','d'),
('esports-lab','Esports Lab','Floor 3','Computer Lab',12,'08:30',120,'Competition-ready PCs with streaming software.','Gaming PCs;Streaming Kit;Power Outlets','','d'),
('meeting-1','Meeting Room 1','Floor 1','Meeting Room',6,'08:30',60,'Private room for one-to-ones and small meetings.','Smart Screen;Whiteboard;Power Outlets','Wheelchair Accessible;Quiet Zone','d'),
('meeting-2','Meeting Room 2','Floor 1','Meeting Room',10,'08:30',120,'Larger meeting room for society and project meetings.','Smart Screen;Whiteboard;Power Outlets','Wheelchair Accessible','d'),
('recording-studio','Recording Studio','Ground Floor','Creative Studio',6,'08:30',180,'Professional studio with control room.','Mixing Desk;Microphones;Power Outlets','','s'),
('rehearsal-1','Rehearsal Room 1','Ground Floor','Creative Studio',6,'08:30',120,'Band rehearsal space. Loud playing is fine.','Drum Kit;Amplifiers;PA System','','s'),
('rehearsal-2','Rehearsal Room 2','Ground Floor','Creative Studio',5,'08:30',120,'Band rehearsal space. Loud playing is fine.','Drum Kit;Amplifiers;PA System','Wheelchair Accessible','s'),
('dj-studio-1','DJ Studio 1','Ground Floor','Creative Studio',3,'08:30',120,'DJ set-up for practice and mix recording.','DJ Decks;Power Outlets','Wheelchair Accessible','s'),
('dj-studio-2','DJ Studio 2','Ground Floor','Creative Studio',3,'08:30',120,'DJ set-up for practice and mix recording.','DJ Decks;Power Outlets','','s'),
('production-pod','Music Production Pod','Ground Floor','Creative Studio',2,'08:30',120,'Logic Pro X workstation for producing and mixing.','Logic Pro X;Studio Monitors;Power Outlets','Quiet Zone','s'),
('green-screen','Green Screen Studio','Floor 2','Creative Studio',10,'08:30',180,'Chroma key studio with lighting.','Green Screen;Lighting;Power Outlets','Wheelchair Accessible','s'),
('post-production','Post-Production Suite','Floor 2','Creative Studio',4,'08:30',180,'Edit and grade video and audio.','Dual Monitors;Studio Monitors;Power Outlets','Wheelchair Accessible;Quiet Zone','q'),
('art-room','Traditional Art Room','Floor 2','Creative Studio',15,'08:30',180,'Space for drawing, painting and model making.','Art Supplies;Drawing Tables;Sink','Wheelchair Accessible','a'),
('performance-space','Performance Space','Ground Floor','Creative Studio',40,'09:00',180,'Live room with stage and PA for rehearsals and showcases.','PA System;Stage Lighting;Stage','Wheelchair Accessible','s')
) as x(s,n,f,t,cap,o,m,d,e,a,r);
