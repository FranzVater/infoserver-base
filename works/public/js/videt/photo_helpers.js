   /********************************************************************
   #
   #    Program/Module: photo_helpers.js
   #
   #--------------------------------------------------------------------
   #
   # Copyright (c) 2023 by Franz Vater (FranzVater@videt.de)
   #
   # Licensed under the Apache License, Version 2.0 (the "License");
   # you may not use this file except in compliance with the License.
   # You may obtain a copy of the License at
   #
   #  http://www.apache.org/licenses/LICENSE-2.0
   #
   # Unless required by applicable law or agreed to in writing, software
   # distributed under the License is distributed on an "AS IS" BASIS,
   # WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or 
   # implied.
   # See the License for the specific language governing permissions and
   # limitations under the License.
   #
   #********************************************************************/




// global variables
var curindx = 0;
const images = [];
var lastselected = 0;
var scroll = 0;

// update select form elements

function updateSelects(picnum, formelm, dataelm) {
   // x= list of options in this input widget 
   var x= document.getElementById(formelm);
   // meta data read from the preview 
   var dat= document.getElementById(picnum + dataelm).innerHTML.split(',');
   
   // remove all "selected" attributes
   for(i=0; i<x.options.length;i++){
      x.options[i].removeAttribute('selected')
   }
   // add "selected=true" for all data elements found
   for(k=0; k<dat.length;k++){
      for(i=0; i<x.options.length;i++){
         if ((x.options[i].innerHTML.toLowerCase() === dat[k].toLowerCase())) {
            x.options[i].setAttribute('selected',true);
         }
      }
   }

   $("#" + formelm).trigger("chosen:updated");
}

// load selected image (by number) into main photo 
// URL of the photo/video behind a preview. data-src is set by PhotostockAlbum;
// older pages without it use the same file name below /images/.
function mediaUrl(picnum) {
   var node = document.getElementById('preview' + picnum);
   return node.dataset.src ? new URL(node.dataset.src, location.href).href
                           : node.src.replace("/previews/", "/images/");
}

function isVideoUrl(url) {
   return /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(url.split(/[?#]/)[0]);
}

function loadPhoto(picnum) {
   // update curindx if not done 
   for (var i=0; i<images.length; i++) {
      if (images[i] === picnum) {
         curindx = i;
         break;
      }
   }
   
   let edit = inEditMode();
   lastselected = picnum; // memorize selected photo
   
   // get filename from path   
   var imageUrl = mediaUrl(picnum);

   if (isVideoUrl(imageUrl)) {
      if (edit == '0') {
         document.getElementById("video").src = imageUrl;
         document.getElementById("video").style.visibility = 'visible';
         document.getElementById("photo").style.visibility = 'collapse';
         document.getElementById("video").style['height'] = '';
         document.getElementById("photo").style['height'] = '1px';
         // set fullscreen image also
         document.getElementById("fullscreenVideo").src=imageUrl;
      } else {
         document.getElementById("video").src = imageUrl;
         document.getElementById("video").style.visibility = 'collapse';
         document.getElementById("photo").style.visibility = 'collapse';
         document.getElementById("video").style['height'] = '1px';
         document.getElementById("photo").style['height'] = '1px';
         // set fullscreen image also
         document.getElementById("fullscreenVideo").src=imageUrl;
      }
   } else {
      if (edit == '0') {
         document.getElementById("photo").src = imageUrl;
         document.getElementById("photo").style.visibility = 'visible';
         document.getElementById("video").style.visibility = 'collapse';
         document.getElementById("photo").style['height'] = '';
         document.getElementById("video").style['height'] = '1px';
         // set fullscreen image also
         document.getElementById("fullscreenPhoto").src=imageUrl;
         // set printable image also
         document.getElementById("photo_print").src = imageUrl;
      } else {
         document.getElementById("photo").src = imageUrl;
         document.getElementById("photo").style.visibility = 'collapse';
         document.getElementById("video").style.visibility = 'collapse';
         document.getElementById("photo").style['height'] = '1px';
         document.getElementById("video").style['height'] = '1px';
         // set fullscreen image also
         document.getElementById("fullscreenPhoto").src=imageUrl;
         // set printable image also
         document.getElementById("photo_print").src = imageUrl;
      }
   }
  
   // remove all preview markers
   for (var i=0; i<images.length; i++) {
      document.getElementById("preview_box" + images[i]).style.border = '1px solid silver'
   }
   // set current preview marker
   document.getElementById("preview_box" + picnum).style.border = '2px solid magenta';
  
   if (edit == '0') {
      // set read-only meta data
      document.getElementById("photo_title").innerHTML = document.getElementById(picnum + "_title").innerHTML;
      document.getElementById("photo_headline").innerHTML = document.getElementById(picnum + "_headline").innerHTML;
      document.getElementById("photo_description").innerHTML = document.getElementById(picnum + "_description").innerHTML;
      document.getElementById("photo_city").innerHTML = document.getElementById(picnum + "_city").innerHTML;
      document.getElementById("photo_country").innerHTML = document.getElementById(picnum + "_country").innerHTML;
      document.getElementById("photo_location").innerHTML = document.getElementById(picnum + "_location").innerHTML;
      document.getElementById("photo_date").innerHTML = document.getElementById(picnum + "_date").innerHTML;
      document.getElementById("photo_events").innerHTML = document.getElementById(picnum + "_events").innerHTML;
      document.getElementById("photo_persons").innerHTML = document.getElementById(picnum + "_persons").innerHTML;
      document.getElementById("photo_tags").innerHTML = document.getElementById(picnum + "_tags").innerHTML;
      document.getElementById("photo_gps").innerHTML = document.getElementById(picnum + "_gps").innerHTML;
      document.getElementById("photo_album").innerHTML = document.getElementById(picnum + "_album").innerHTML;
      document.getElementById("photo_name").innerHTML = document.getElementById(picnum + "_name").innerHTML;

      // set printable image
      document.getElementById("photo_title_print").innerHTML = document.getElementById(picnum + "_title").innerHTML;
      document.getElementById("photo_headline_print").innerHTML = document.getElementById(picnum + "_headline").innerHTML;
      document.getElementById("photo_description_print").innerHTML = document.getElementById(picnum + "_description").innerHTML;
      document.getElementById("photo_city_print").innerHTML = document.getElementById(picnum + "_city").innerHTML;
      document.getElementById("photo_country_print").innerHTML = document.getElementById(picnum + "_country").innerHTML;
      document.getElementById("photo_location_print").innerHTML = document.getElementById(picnum + "_location").innerHTML;
      document.getElementById("photo_date_print").innerHTML = document.getElementById(picnum + "_date").innerHTML;
      document.getElementById("photo_events_print").innerHTML = document.getElementById(picnum + "_events").innerHTML;
      document.getElementById("photo_persons_print").innerHTML = document.getElementById(picnum + "_persons").innerHTML;
      document.getElementById("photo_tags_print").innerHTML = document.getElementById(picnum + "_tags").innerHTML;
      document.getElementById("photo_gps_print").innerHTML = document.getElementById(picnum + "_gps").innerHTML;
      document.getElementById("photo_album_print").innerHTML = document.getElementById(picnum + "_album").innerHTML;
      document.getElementById("photo_name_print").innerHTML = document.getElementById(picnum + "_name").innerHTML;
   } else {
      // preset form inputs
      document.getElementById("form_meta_Title_0").value = document.getElementById(picnum + "_title").innerHTML;
      document.getElementById("form_meta_Headline_0").value = document.getElementById(picnum + "_headline").innerHTML;
      document.getElementById("form_meta_CountryCode_0").value = document.getElementById(picnum + "_countrycode").innerHTML; 
      document.getElementById("form_meta_Location_0").value = document.getElementById(picnum + "_location").innerHTML;
      document.getElementById("form_meta_DateTime_0").value = document.getElementById(picnum + "_date").innerHTML;
      document.getElementById("form_meta_GPS_0").value = document.getElementById(picnum + "_gpsshort").innerHTML;
      document.getElementById("form_meta_Description_0").value = document.getElementById(picnum + "_description").innerHTML;
      document.getElementById("form_meta_City_0").value = document.getElementById(picnum + "_city").innerHTML;

      document.getElementById("form_FileName").value = document.getElementById(picnum + "_name").innerHTML;
      document.getElementById("form_FilePath").value = document.getElementById(picnum + "_album").innerHTML + "/" + document.getElementById(picnum + "_name").innerHTML;

      // -----------------------------------------------------------------------
      // persons, cities, events and remaining other tags must be set as options
      // of an SELECT form element
      // -----------------------------------------------------------------------

      // PERSONS
      updateSelects(picnum, "form_meta_Persons_0", "_persons");
      // EVENTS
      updateSelects(picnum, "form_meta_Events_0", "_events");
      // TAGS
      updateSelects(picnum, "form_meta_Tags_0", "_tags");
      // COUNTRYCODE
      updateSelects(picnum, "form_meta_CountryCode_0", "_countrycode");
   }
}


// load next image into main photo 
function loadNextPhoto() {
   if (curindx < (images.length - 1)) {
      curindx++;
      loadPhoto(images[curindx]);
   }
}


// load previous image into main photo 
function loadPreviousPhoto() {
   if (curindx > 0) {
      curindx--;
      loadPhoto(images[curindx]);
   }
}


// load first image into main photo 
function loadFirstPhoto() {
   let picnum = images[0];
   curindx = 0;
   loadPhoto(picnum);
}


// load last image into main photo 
function loadLastPhoto() {
   let picnum = images[images.length - 1];
   curindx = [images.length - 1];
   loadPhoto(picnum);
}


// reselect last selected image 
function loadLastSelectedPhoto() {
   for (var i=0; i<images.length; i++) {
      if (images[i] === lastselected) {
         // last selected photo still exists
         loadPhoto(lastselected);
         return;
      }
   }
   // last selected photo disappeared, select first
   loadFirstPhoto();
}


// switch between main photo/video and full screen photo/video
function fullscreenImage() {
   var curnum = images[curindx];

   //set main image to selected photo or video
   var which = '';
   var selected = '';
   
   if (isVideoUrl(mediaUrl(curnum))) {
      which = 'overlayVideo'
      other = 'overlayPhoto'
      selected = document.getElementById("fullscreenVideo").src;
   } else {
      which = 'overlayPhoto'
      other = 'overlayVideo'
      selected = document.getElementById("fullscreenPhoto").src;
   }
   
   if (document.getElementById(which).style.visibility === 'visible') {
      document.getElementById(which).style.visibility = 'collapse'
   } else {
      document.getElementById(which).style.visibility = 'visible'
      document.getElementById(which).style['height'] = '100%';
      document.getElementById(which).style['width']  = '100%';
   }
  
   document.getElementById(which).src=selected;
   document.getElementById(other).src="";
}


function inEditMode () {
   let myUrl = window.location.href.toString().split(window.location.host)[1];
   const pattern1 = /edit=1/;

   if (pattern1.exec(myUrl)) {
      // edit=1
      return true;
   } else {
      // edit=0 or not set
      return false;
   }
}


function toggleEditMode () {
   let myUrl = window.location.href.toString().split(window.location.host)[1];
   const pattern0 = /edit=0/;
   const pattern1 = /edit=1/;

   if (pattern1.exec(myUrl)) {
      // edit=1 : change to edit=0
      var newUrl = myUrl.replace("edit=1", "edit=0");
   } else if (pattern0.exec(myUrl)) {
      // edit=0 : change to edit=1
      var newUrl = myUrl.replace("edit=0", "edit=1");
   } else {
      // edit= not set : add edit=1 to url
      var newUrl = myUrl + "&edit=1";
   }
   
   const pattern2 = /lastselected=[0-9]+/ ;
   if (pattern2.exec(newUrl)) {
      // parameter exists
      var newUrl1 = newUrl.replace(pattern2,"lastselected=" + lastselected);
   } else {
      // parameter not yet set
      var newUrl1 = newUrl + "&lastselected=" + lastselected;
   }

   const pattern3 = /scroll=[0-9]+/ ;
   if (pattern3.exec(newUrl1)) {
      // parameter exists
      var newUrl2 = newUrl1.replace(pattern3,"scroll=" + scroll);
   } else {
      // parameter not yet set
      var newUrl2 = newUrl1 + "&scroll=" + scroll;
   }

   window.location.href = newUrl2;
}


function goBackHome() {
   // get url from hidden element
   lastselected = 0;
   var homeurl = '../site/index.html';
   window.location.href = homeurl;
}

function goUp() {
   // get url from hidden element
   lastselected = 0;
   var albumurl = document.getElementById('albumurl').value;
   window.location.href = albumurl;
}

function refreshPage() {
   // get url from hidden element
   lastselected = 0;
   var thisurl = document.getElementById('thisurl').value;
   window.location.href = thisurl;
}


var current_selectall = 1;
function selectall() {
   if (current_selectall == 0) {
      current_selectall = 1;         
      var ff = document.querySelectorAll("#previewframe") ;
      var cb = ff[0].querySelectorAll('input[type="checkbox"]');
      for(i in cb) {
            cb[i].checked=false;
      }
   }
   else {
      current_selectall = 0;         
      var ff = document.querySelectorAll("#previewframe") ;
      var cb = ff[0].querySelectorAll('input[type="checkbox"]');
      for(i in cb) {
            cb[i].checked=true;
      }
   };
}


function resizeElements() {
   var iw = window.innerWidth;
   var ih = window.innerHeight;

   // manage the dimensions of elements
   let previewW = 180;    // fixed width of single preview
   // right edge of the control bar; measured because skins may scale it (CSS zoom)
   let controlEl = document.querySelector('.control');
   let controlW = controlEl ? Math.ceil(controlEl.getBoundingClientRect().right) : 80;
   let commandW = 150;    // fixed width of command column
   let scrollbarW  = 10;  // approx. witdh of scrollbars
   let margins = 6;       // margins between elements
   let topPos = 6;        // top position of all elements
   let fraction = 30;     // percentage of usable screen width for previews
   
   let previewCols = Math.trunc((((iw -controlW -margins) / (100 / fraction)) -scrollbarW) / previewW) ;
   document.getElementById("previews").style['height'] = (ih - topPos - margins) + "px";
   document.getElementById("previews").style['width']  = (previewCols * previewW + scrollbarW) + "px";
   document.getElementById("previewframe").style['width']  = (previewCols * previewW) + "px";
   
//   var mainMetaL = (previewCols * previewW + scrollbarW + margins + margins + controlW) + "px";
   
   if (inEditMode()) {
      var commandL  = previewCols * previewW + scrollbarW + margins + margins + controlW;
      var mainMetaL = commandL + margins + commandW + margins;
      var mainmetaW = (iw - commandW - (previewCols * previewW + (2 * scrollbarW) + (3 * margins) + controlW));
   } else {
      var commandL  = 0;
      var mainMetaL = previewCols * previewW + scrollbarW + margins + margins + controlW;
      var mainmetaW = (iw - (previewCols * previewW + (2 * scrollbarW) + (3 * margins) + controlW));
   }
    
   document.getElementById("mainmeta").style['left']   = mainMetaL + "px";
   document.getElementById("mainmeta").style['width']  = mainmetaW + "px";
   document.getElementById("mainmeta").style['height'] = (ih - 10) + "px";
   document.getElementById("mainmeta").style['top']    = topPos + "px";
   document.getElementById("photo").style['max-width']  = mainmetaW + "px";
   document.getElementById("photo").style['max-height'] = (ih - 10) + "px";
   document.getElementById("video").style['max-width']  = mainmetaW + "px";
   document.getElementById("video").style['max-height'] = (ih - 10) + "px";
   try {
      document.getElementById("command").style['left'] = commandL + "px";
   } catch (error) {
   }

   
}

// Event handlers


// If the DOM tree is parsed
document.addEventListener("DOMContentLoaded", function(){
   var imageelements = document.images;

   // set scroll event listener to previews
   const previews = document.getElementById("previews");

   previews.addEventListener("scroll", (event) => {
      scroll = document.getElementById("previews").scrollTop;
   });

   // build array of previews
   const pattern = /^preview([0-9]+)$/;
   var arrayindex = 0;
   for (var i=0; i<imageelements.length; i++) {
      var imageelement = imageelements[i].id;
      let match = pattern.exec(imageelements[i].id);
      if (match) {
         images[arrayindex] = match[1];
         arrayindex++;
      }
   }
   resizeElements();
   
   const searchParams = new URLSearchParams(window.location.search);

   // get last selected photo if any
   try {
      lastselected = searchParams.get('lastselected') ;
   } catch(error) {
   }

   // scroll to former position
   try {
      let scroll = searchParams.get('scroll') ;
      document.getElementById('previews').scrollTop = scroll;
   } catch(error) {
   }

   loadLastSelectedPhoto();
});


// If the window size changes
window.addEventListener('resize', function(event) {
    resizeElements();
}, true);


document.addEventListener('keydown', function(e) {
   var tag = document.activeElement ? document.activeElement.tagName : '';
   if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
   if (e.key === 'ArrowRight') loadNextPhoto();
   if (e.key === 'ArrowLeft')  loadPreviousPhoto();
});


function showCmdError(msg) {
   var el = document.getElementById('cmd_error');
   if (!el) return;
   el.textContent = msg;
   setTimeout(function() { el.textContent = ''; }, 3000);
}

function requirePhoto() {
   var fn = document.getElementById('form_FileName');
   if (!fn || !fn.value) { showCmdError('Bitte Bild auswählen.'); return false; }
   return true;
}

function requireChecked() {
   var checked = document.querySelectorAll('#previewframe input[type="checkbox"]:checked');
   if (!checked.length) { showCmdError('Bitte Bilder auswählen.'); return false; }
   return true;
}

function submitCommand(action) {
   document.getElementById('action').value = action;
   document.getElementById('photoAction').setAttribute('action', updateLastSelected());
   document.getElementById('photoAction').submit();
}

// delete selected photos
function command_deletePhoto() {
   if (!requireChecked()) return;
   if (askDelete('Sollen die ausgewählten Bilder wirklich gelöscht werden?')) {
      submitCommand('deletePhoto');
   }
}

function command_turn90leftPhoto() {
   if (!requireChecked()) return;
   submitCommand('turn90leftPhoto');
}

function command_turn90rightPhoto() {
   if (!requireChecked()) return;
   submitCommand('turn90rightPhoto');
}

function command_turn180Photo() {
   if (!requireChecked()) return;
   submitCommand('turn180Photo');
}

function command_flipPhoto() {
   if (!requireChecked()) return;
   submitCommand('flipPhoto');
}

function command_makeSymbol() {
   if (!requireChecked()) return;
   submitCommand('makeSymbolPhoto');
}

function command_sendMetaPhoto() {
   if (!requireChecked()) return;
   submitCommand('sendMetaPhoto');
}


function updateLastSelected () {
   const pattern = /lastselected=[0-9]+/ ;
   let submitUrl = document.getElementById('photoAction').getAttribute('action');
   let newUrl ;
   
   if (pattern.exec(submitUrl)) {
      // parameter exists
      newUrl = submitUrl.replace(pattern,"lastselected=" + lastselected);
   } else {
      // parameter not yet set
      newUrl = submitUrl + "&lastselected=" + lastselected;
   }

   const pattern2 = /scroll=[0-9]+/ ;
   if (pattern2.exec(submitUrl)) {
      // parameter exists
      newUrl2 = newUrl.replace(pattern2,"scroll=" + scroll);
   } else {
      // parameter not yet set
      newUrl2 = newUrl + "&scroll=" + scroll;
   }
   return newUrl2;
}



// not used
function photostock_executeCmd(cmd) {
   var updateCmd = {'update':'TEST'};   
   var updateData = [];   
   
    $.ajax(
       {
          url:'/ajax/v1.0/photostock/photostock.control/update',
          type:'POST',
          contentType:"application/x-www-form-urlencoded;charset=UTF-8",
          error:function(xhr){
             alert('An error occured: ' + xhr.status + ' ' + xhr.statusText);
          },
          async:true,
          
          success:function(result){
             var updatestatus = JSON.parse(JSON.stringify(result.Result));
             if (updatestatus == 'ERROR') {
                var errormsg = JSON.parse(JSON.stringify(result.Message));
                alert('\n' + errormsg + '\nMöglicherweise gab es einen Konflikt.\nAlle Änderungen wurden verworfen');
             }
//            $tablename\_data   = JSON.parse(JSON.stringify(result.Records));
//            $tablename\_widget.loadData($tablename\_data);
//            document.getElementById('$tablename\_Warning').innerHTML ='' 
          },
          data:JSON.stringify(updateData)
       }
   );
}





