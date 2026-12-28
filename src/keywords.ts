// Keyword help shown by completion and hover.

export interface FrmKeyword {
  label: string;
  detail: string;
  documentation: string;
}

export const keywords: FrmKeyword[] = [
    {
        label: "vxdbase_winstyle",
        detail: `Sets format of window, either 'only' or 'VXUI'. Certain functions only work with one of the two styles.
dual database windows only work with VXUI and must then be set in both database forms.`,
        documentation: `Example:\n
\`\`\`vertexfrm
vxdbase_winstyle= VXUI
\`\`\`
Example2:\n
\`\`\`vertexfrm
vxdbase_winstyle= only
\`\`\`
`
    },
    {
        label: "header",
        detail: `Sets window header/title text.`,
        documentation: `Example:\n
\`\`\`vertexfrm
header = "window header"
\`\`\`
`
    },
    {
        label: "port_size",
        detail: `Sets the form's size, given in rows/columns. can be set to 0 0 to autosize based on content (sometimes does not size properly).`,
        documentation: `Example:\n
\`\`\`vertexfrm
port_size = 12 74
\`\`\`
Example2:\n
\`\`\`vertexfrm
port_size = rows columns
\`\`\`
`
    },
    {
        label: "text_font",
        detail: `Font of the texts and of OK/Cancel in an "only" form; VXUI ignores it.
- 3 = Courier, bold
- 4 = sans-serif, bold and larger
- 5 = small sans-serif (Microsoft Sans Serif)
- 6 = small sans-serif (Arial)
- 8 = Courier, larger
- other numbers, or no text_font = Courier`,
        documentation: `Example:\n
\`\`\`vertexfrm
text_font = 5
\`\`\`
`
    },
    {
        label: "field_font",
        detail: `Font of the form's buttons in an "only" form; VXUI ignores it. The numbers are those of text_font; without field_font it is Courier.`,
        documentation: `Example:\n
\`\`\`vertexfrm
field_font = 5
\`\`\`
`
    },
    {
        label: "has_pulldowns",
        detail: `vxdbase_winstyle = only: sets that window has pulldown menu along the top, if 1, 0 = no pulldown menu. File,Edit,Links,Show tabs are part of dropdown menu. 1 is default if nothing is set. does nothing if vxdbase_winstyle = VXUI.`,
        documentation: `Example:\n
\`\`\`vertexfrm
has_pulldowns = 1
has_pulldowns = 0
\`\`\`
`
    },
    {
        label: "ok_button",
        detail: `Sets if form has an OK button or not. 1 = has OK button, 0 = no OK button. 1 is default if nothing is set.`,
        documentation: `Example:\n
\`\`\`vertexfrm
ok_button = 1
ok_button = 0
\`\`\`
`
    },
    {
        label: "cancel_button",
        detail: `Sets if form has a Cancel button or not. 1 = has Cancel button, 0 = no Cancel button. 1 is default if nothing is set.`,
        documentation: `Example:\n
\`\`\`vertexfrm
cancel_button = 1
cancel_button = 0
\`\`\`
`
    },
    {
        label: "help_button",
        detail: `Sets if form has a Help button or not. 1 = has Help button, 0 = no Help button. 0 is default if nothing is set.`,
        documentation: `Example:\n
\`\`\`vertexfrm
help_button = 1
help_button = 0
\`\`\`
`
    },
    {
        label: "save_button",
        detail: `Sets if form has a Save button or not. 1 = has Save button, 0 = no Save button. 0 is default if nothing is set.`,
        documentation: `Example:\n
\`\`\`vertexfrm
save_button = 1
save_button = 0
\`\`\`
`
    },
    {
        label: "ok_label",
        detail: `Sets custom text for the OK button`,
        documentation: `Example:\n
\`\`\`vertexfrm
ok_label=  "ok_button_text"
\`\`\`
`
    },
    {
        label: "cancel_label",
        detail: `Sets custom text for the Cancel button`,
        documentation: `Example:\n
\`\`\`vertexfrm
cancel_label=  "cancel_button_text"
\`\`\`
`
    },
    {
        label: "help_label",
        detail: `Sets custom text for the Help button`,
        documentation: `Example:\n
\`\`\`vertexfrm
help_label=  "help_button_text"
\`\`\`
`
    },
    {
        label: "save_label",
        detail: `Sets custom text for the Save button`,
        documentation: `Example:\n
\`\`\`vertexfrm
save_label=  "save_button_text"
\`\`\`
`
    },
    {
        label: "help_file",
        detail: `Sets custom help file to open when pressing help button.`,
        documentation: `Example:\n
\`\`\`vertexfrm
help_file= helpfile.txt
\`\`\`
`
    },
    {
        label: "status_bar",
        detail: `NONE No status bar. 
FRAME The bottom of the frame/page. 
DIALOG The bottom of the dialog.`,
        documentation: `Example:\n
\`\`\`vertexfrm
status_bar= NONE
\`\`\`
`
    },
    {
        label: "page_header",
        detail: `Defines a tab inside a form and also the name of said tab.`,
        documentation: `Example:\n
\`\`\`vertexfrm
page_header(1) = "Tab1"
\`\`\`
Example2:\n
\`\`\`vertexfrm
page_header(tabindex) = "Tab Name"
\`\`\`
`
    },
    {
        label: "page_listview",
        detail: `Makes the form a list view and sets the table's position and size.
- page: page_header index the table is shown on; 0 = every page that has no table of its own
- srow scol: starting row and column
- nrow ncol: height in rows and width in columns
- mode: +1 the table keeps its width when the user resizes the window, +2 it keeps its height; with 1+2 the window can't be resized

The columns are the fields (field type +4096, exo fields, are controls instead). Fields shown on every page come first, ordered by start column and then index; then the fields of opt_field(page) in listed order.
The column heading is the text with the same index as the field; its row and column don't matter.
Of a column field's values only the type and the width matter; width 0 fits the column to its content and heading.`,
        documentation: `Example:\n
\`\`\`vertexfrm
page_listview(0)= 1 1 14 140 0
\`\`\`
Example2:\n
\`\`\`vertexfrm
page_listview(page)= srow scol nrow ncol mode
\`\`\`
`
    },
    {
        label: "filter_row",
        detail: `List view filter row above the rows.
- 0 = no filter row
- 1 = normal filter row (default up to 24.0)
- 2 = a list of the different values in the unfiltered list; filters the whole list again
- 3 = a list of the different values in the current list; filters cumulatively (20.0)
- 11 = the list header's native filter (default from 25.0)
- 12 = filter button with the values of the unfiltered list (25.0)
- 13 = filter button with the values of the current list, cumulative (25.0)`,
        documentation: `Example:\n
\`\`\`vertexfrm
filter_row= 0
\`\`\`
Example2:\n
\`\`\`vertexfrm
filter_row= mode
\`\`\`
`
    },
    {
        label: "autofit_mode",
        detail: `How list view columns with width 0 get their width (21.0).
- 0 = no effect
- +1 = fit the column content
- +2 = fit the column heading
- +4 = only when the form is first opened; later the saved (possibly user-changed) widths are used
- +8 = all columns, also those with a width other than 0`,
        documentation: `Example:\n
\`\`\`vertexfrm
autofit_mode= 1+2
\`\`\`
Example2:\n
\`\`\`vertexfrm
autofit_mode= mode
\`\`\`
`
    },
    {
        label: "sort_mode",
        detail: `Sort order used when a list view column heading is clicked, when it should differ from the field type (26.0). Each value is a mode letter followed by a field index:
- A = textual (A1B, A10B, A2B, ...)
- B = textual-numeric (A1B, A2B, A10B, ...)
- N = numeric
- L = by length, then textual
- R = revision codes (1, 2, ..., 10 / 01, 02, ... / A, B, ..., Z, AA, ...)`,
        documentation: `Example:\n
\`\`\`vertexfrm
sort_mode= R1
\`\`\`
Example2:\n
\`\`\`vertexfrm
sort_mode= mode1field1 mode2field2 ...
\`\`\`
`
    },
    {
        label: "sort_order",
        detail: `Initial sort order of the list, by field index; a negative index sorts that field in reverse (26.0). Overrides the order from the group keyword and uses the sort_mode modes.`,
        documentation: `Example:\n
\`\`\`vertexfrm
sort_order= -1 -2
\`\`\`
Example2:\n
\`\`\`vertexfrm
sort_order= field1 field2 ...
\`\`\`
`
    },
    {
        label: "start_page",
        detail: `The page (page_header index) that is active when the form opens.`,
        documentation: `Example:\n
\`\`\`vertexfrm
start_page= 2
\`\`\`
Example2:\n
\`\`\`vertexfrm
start_page= page
\`\`\`
`
    },
    {
        label: "opt_text",
        detail: `keyword for defining text that should belong and only be visible to certain tab. texts that are not defined with opt_text will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_text(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_text(tabindex) = textindex1 textindex2 textindexn...
\`\`\`
`
    },
    {
        label: "opt_field",
        detail: `keyword for defining fields that should belong and only be visible to certain tab. fields that are not defined with opt_field will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_field(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_field(tabindex) = fieldindex1 fieldindex2 fieldindexn...
\`\`\`
`
    },
    {
        label: "opt_pushbutton",
        detail: `(OLD, use opt_button instead)keyword for defining pushbuttons that should belong and only be visible to certain tab. pushbuttons that are not defined with opt_pushbutton will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_pushbutton(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_pushbutton(tabindex) = pushbuttonindex1 pushbuttonindex2 pushbuttonindexn...
\`\`\`
`
    },
    {
        label: "opt_button",
        detail: `keyword for defining buttons that should belong and only be visible to certain tab. buttons that are not defined with opt_button will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_button(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_button(tabindex) = buttonindex1 buttonindex2 buttonindexn...
\`\`\`
`
    },
    {
        label: "opt_image",
        detail: `keyword for defining images that should belong and only be visible to certain tab. images that are not defined with opt_image will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_image(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_image(tabindex) = imageindex1 imageindex2 imageindexn...
\`\`\`
`
    },
    {
        label: "opt_bgimage",
        detail: `keyword for defining background images that should belong and only be visible to certain tab. background images that are not defined with opt_bgimage will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_bgimage(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_bgimage(tabindex) = imageindex1 imageindex2 imageindexn...
\`\`\`
`
    },
    {
        label: "opt_preview",
        detail: `keyword for defining preview windows that should belong and only be visible to certain tab. preview windows that are not defined with opt_preview will be shown on all tabs.`,
        documentation: `Example:\n
\`\`\`vertexfrm
opt_preview(1) = 1 2 3 4 5
\`\`\`
Example2:\n
\`\`\`vertexfrm
opt_preview(tabindex) = previewindex1 previewindex2 previewindexn...
\`\`\`
`
    },
    {
        label: "group",
        detail: `group defines selection order of fields. All fields must belong to a group, usually group 1. Group 2 is for forms on two databases: the fields of the sub database, such as d_OPTIONS in the component database.
Types:
- 1 = Lines can be added
- 2 = Lines can be deleted
- 4 = Browse order will not change
- 8 = The specified browse order will be used
- 16 = The first predefined choice is the default when a line is inserted
- 32 = List view: adding a line with $ADDROW runs the trigger of the field with the cursor
- 64 = No Save button and no saving with Ctrl+U; OK still saves
- 128 = List view: only one line can be selected
- 256 = List view: the selection is hidden while the list doesn't have the focus
- 512 = List view: clicking a column heading doesn't sort (25.0)
- 1024 = List view: no column headings (26.0)`,
        documentation: `Example:\n
\`\`\`vertexfrm
group(1)= 1+2 1 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20
\`\`\`
Example2:\n
\`\`\`vertexfrm
group(groupnr)= type RL field1 field2 fieldn...
\`\`\`
`
    },
    {
        label: "text",
        detail: `adds given text to form.
In VXUI: "-[ncol]*" is a horizontal line, "|[nrow]*" a vertical one, "Title#[nrow,ncol]*" a box and "Title#[0,ncol]*" a line with text; a negative column right-aligns the text there.
An "only" form prints those as text. The old colour and font codes (\\R, \\I, \\_ ...) style nothing: "only" drops them, VXUI prints them.`,
        documentation: `Example:\n
\`\`\`vertexfrm
text= 1 5 "Hello World"
\`\`\`
Example2:\n
\`\`\`vertexfrm
text(1)= 1 5 "Hello World"
\`\`\`
Example3:\n
\`\`\`vertexfrm
text(index)= row column "text"
\`\`\`
`
    },
    {
        label: "image",
        detail: `adds given image to form. Searches images from directory: forms/images/ if no $DIR path is given.
Types:
- +1   = the image's area keeps its width when the user resizes the window
- +2   = it keeps its height; with 1+2 the window can't be resized
- +64  = use alpha channel for transparency
- +128 = use top left corner for transparency
The picture is shrunk to fit its area, never enlarged; 0 rows or columns = the picture's own size. An "only" form shows no images.
Supported file formats: BMP, JPG, TIF, GIF, PNG`,
        documentation: `Example:\n
\`\`\`vertexfrm
image(1)= 13 10 24 100 1+2 "image.png"
\`\`\`
Example2:\n
\`\`\`vertexfrm
image(index)= rowupperleftcorner columnupperleftcorner maxrowsize maxcolumnsize type "image-filename"
\`\`\`
`
    },
    {
        label: "bgimage",
        detail: `adds a background image or colour behind the form. Searches images from directory: forms/images/ if no $DIR path is given.
An "only" form shows none. Several are drawn in index order, the highest on top. If a form has none, Vertex reads def_bg_*.vxf in the forms folder.
Width and height: pixels, -1 = fit to the area, 0 = the image's own size
Transparency: 0 = opaque, 255 = fully transparent
Modes:
- +64  = use alpha channel for transparency
- +128 = use top left corner for transparency
Placements:
- FRAME    = inside of the frame
- NOTFRAME = outside the frame (main database only)
- DIALOG   = full dialog (main database only)

Alignments: TOPLEFT, TOPMID, TOPRIGHT, MIDLEFT, MIDMID, MIDRIGHT, BOTTOMLEFT, BOTTOMMID, BOTTOMRIGHT, TILED
Instead of a file, "RGB(red,green,blue)" fills with a colour.
Supported file formats: BMP, JPG, TIF, GIF, PNG`,
        documentation: `Example:\n
\`\`\`vertexfrm
bgimage(1)= -1 -1 0 0 FRAME TOPLEFT "RGB(255,255,0)"
\`\`\`
Example2:\n
\`\`\`vertexfrm
bgimage(index)= width height transparency mode placement alignment "image-filename"
\`\`\`
`
    },
    {
        label: "field",
        detail: `adds a field to the form.
Styles:
- +1 = Field is active, usually is set.
- +2 = user freetype disallowed, only dropdown options or buttons can set value to field.
- +4 = locked field, can not be modified by user or buttons or dropdown options.
- +8 = Value must be set to field before closing form is accepted. (cancelling form still works, saving won't work if field is empty)
- +16 = Field is unique, can not have the same value across multiple rows of database. A value that exists is refused; empty is allowed.
- +32 = Search form: finds this value or more
- +64 = Search form: finds this value or less
- +96 (32+64) = Search form: finds everything but this value
- +128 = F3 opens what the field names: a text if the field's name starts with T, an image with I, a database with D. Seen in "only" forms, not in VXUI revision 2.
- +256 = The file associated with the previous operation (128) 
        will be retrieved from: 
        - the general directory if that is active 
        - the directory defined by the PROJ_ID in the active field
- +512, +1024, +2048 = no effect found in Vertex BD 32.0.12. The manual says of 512 both that the field isn't listed and that long content opens a window.
- +4096 = Exo field, not part of object/database
- +8192 = no frame around field.
- +16384 = text is right aligned inside field.
- +32768 = text is centered inside field.
- +65536 = text is left aligned, also numbers in a list view

In place of the ignore value, 0x00BBGGRR gives the field a background colour in VXUI: 0x0000ffff is yellow.
`,
        documentation: `Example:\n
\`\`\`vertexfrm
field(1)= STUDC 1+4 4 17 12 4 "2x4" "2x6"
\`\`\`
Example2:\n
\`\`\`vertexfrm
field(index)= fieldname style row column length type "prefill_opt1" "prefill_optn..."
\`\`\`
Example3:\n
\`\`\`vertexfrm
field(index)= fieldname style row column length type "path:filename with prefill options"
\`\`\`
`
    },
    {
        label: "pushbutton",
        detail: `adds a button to the form. (old format, should use button instead)`,
        documentation: `Example:\n
\`\`\`vertexfrm
pushbutton(13)=  2 26  {SEL}    @WALL.FRM.SEL.COND(TTYPE);TPL P\n ;!"makes button user can click to run given command/file/filesection"
pushbutton(index)= row column "textinbutton" "@ADTFILETORUN(INPUTPARAM1,INPUTPARAM2...);SectionOfADTFileToRun Type of program:C/P"
\`\`\`
Example2:\n
\`\`\`vertexfrm
pushbutton(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1 DEFAULT\n !"makes little button user can select to set field to given value"
pushbutton(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1\n
pushbutton(index)=   row column "text to right of button" RADIO FIELD=VALUE [DEFAULT] "optional: sets this RADIO button as default ticked"
\`\`\`
Example3:\n
\`\`\`vertexfrm
pushbutton(20)=  9  4  {HORIZ}  CHECKBOX BLK_ON=1;0\n ;!"makes checkbox user can toggle on/off to set given values to field"
pushbutton(index)= row column "text to right of button" CHECKBOX FIELD=VALUEwhenON;VALUEwhenOFF
\`\`\``
    },
    {
        label: "button",
        detail: `adds a button to the form.`,
        documentation: `Example:\n
\`\`\`vertexfrm
button(13)=  2 26  {SEL}    @WALL.FRM.SEL.COND(TTYPE);TPL P\n ;!"makes button user can click to run given command/file/filesection"
button(index)= row column "textinbutton" "@ADTFILETORUN(INPUTPARAM1,INPUTPARAM2...);SectionOfADTFileToRun Type of program:C/P"
\`\`\`
Example2:\n
\`\`\`vertexfrm
button(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1 DEFAULT\n !"makes little button user can select to set field to given value"
button(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1\n
button(index)=   row column "text to right of button" RADIO FIELD=VALUE [DEFAULT] "optional: sets this RADIO button as default ticked"
\`\`\`
Example3:\n
\`\`\`vertexfrm
button(20)=  9  4  {HORIZ}  CHECKBOX BLK_ON=1;0\n ;!"makes checkbox user can toggle on/off to set given values to field"
button(index)= row column "text to right of button" CHECKBOX FIELD=VALUEwhenON;VALUEwhenOFF
\`\`\``
    },
    { //checkbox
        label: "CHECKBOX",
        detail: `adds a checkbox to the form.`,
        documentation: `Example:\n
\`\`\`vertexfrm
pushbutton(20)=  9  4  {HORIZ}  CHECKBOX BLK_ON=1;0\n ;!"makes checkbox user can toggle on/off to set given values to field"
pushbutton(index)= row column "text to right of button" CHECKBOX FIELD=VALUEwhenON;VALUEwhenOFF
\`\`\``
    },
    { //radio
        label: "RADIO",
        detail: `adds a radio button to the form.`,
        documentation: `Example:\n
\`\`\`vertexfrm
pushbutton(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1 DEFAULT\n !"makes little button user can select to set field to given value"
pushbutton(5)=   9 16  {FROM_RIGHT}   RADIO STUD_DIR=1\n
pushbutton(index)=   row column "text to right of button" RADIO FIELD=VALUE [DEFAULT] "optional: sets this RADIO button as default ticked"
\`\`\``
    },
    { //TRIGGER
        label: "trigger",
        detail: `Adds a trigger that is run on certain field/condition.`,
        documentation: `Example:\n
\`\`\`vertexfrm
trigger= 1 fastiron_trigger(TYPE) p/onstart
trigger= 1 fastiron_trigger p
trigger= fieldno programname(INPUTPARAMs) type/extracondition
\`\`\``
    },
];
